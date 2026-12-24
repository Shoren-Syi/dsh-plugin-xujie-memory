"""DSH plugin host admin helper (invoked on demand by Node admin-service.js).

Reads a single JSON request from stdin and writes a single JSON response to stdout.
Reuses the installed ``hippo-proxy`` package directly so all SQLite WAL, FTS5
triggers, Pydantic config validation, and retrieval/packing logic stay 100%
consistent with the running kernel without modifying ``hippo-proxy``.
"""

from __future__ import annotations

import json
import os
import sqlite3
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any

import yaml

from hippo import __version__ as HIPPO_VERSION
from hippo.config import Config, load_config
from hippo.core import budget as budget_mod
from hippo.core.db import supports_trigram
from hippo.core.pack import pack as pack_context
from hippo.core.rank import explain as explain_rank
from hippo.core.rank import l2_search
from hippo.core.store import Store
from hippo.core.turns import estimate_tokens

DEFAULT_PERSONA = """# 我是谁

（在这里写 AI 的人设。这段会**每轮**都进上下文，请控制在 500 token 以内。）

## 行为准则

- 不确定的事，问一次就好，问完不再纠结。
- 不知道就说不知道。人也会忘事，这不是缺陷。
- 做不到的事可以直说，不要硬编。
"""


def _config_path(db_path: Path, explicit: str = "") -> Path:
    if explicit:
        return Path(explicit).expanduser()
    return db_path.parent / "config.yaml"


def _persona_path(db_path: Path) -> Path:
    return db_path.parent / "persona.md"


def _mask_key(key: str) -> str:
    k = (key or "").strip()
    if not k:
        return ""
    if len(k) <= 8:
        return "*" * len(k)
    return f"{k[:4]}{'*' * min(12, len(k) - 8)}{k[-4:]}"


def _deep_merge(base: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    out = dict(base)
    for k, v in patch.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def _open_store(db_path: Path, cfg: Config) -> Store:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    return Store.open(db_path, cfg)


def _load_cfg(db_path: Path, cfg_path: Path) -> Config:
    cfg = load_config(cfg_path) if cfg_path.exists() else load_config(None)
    cfg.db_path = str(db_path)
    return cfg


def _sanitize_config_for_ui(cfg: Config, cfg_path: Path) -> dict[str, Any]:
    data = cfg.model_dump()
    raw_key = str(data.get("deepseek", {}).get("api_key") or "")
    if isinstance(data.get("deepseek"), dict):
        data["deepseek"]["api_key"] = ""
    return {
        "ok": True,
        "version": HIPPO_VERSION,
        "configPath": str(cfg_path),
        "configExists": cfg_path.exists(),
        "apiKeyInConfig": bool(raw_key.strip()),
        "apiKeyMasked": _mask_key(raw_key),
        "config": data,
        "defaults": Config(db_path=str(cfg.db_path)).model_dump(),
    }


def _atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + f".tmp.{os.getpid()}")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def handle_config_get(db_path: Path, cfg_path: Path, _params: dict[str, Any]) -> dict[str, Any]:
    cfg = _load_cfg(db_path, cfg_path)
    return _sanitize_config_for_ui(cfg, cfg_path)


def handle_config_save(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    patch = params.get("config")
    if not isinstance(patch, dict):
        return {"ok": False, "error": "config 必须是对象"}

    existing: dict[str, Any] = {}
    if cfg_path.exists():
        try:
            loaded = yaml.safe_load(cfg_path.read_text(encoding="utf-8")) or {}
            if isinstance(loaded, dict):
                existing = loaded
        except Exception:
            existing = {}

    # Preserve existing config.yaml api_key unless user explicitly replaces or clears it
    existing_key = ""
    if isinstance(existing.get("deepseek"), dict):
        existing_key = str(existing["deepseek"].get("api_key") or "")

    merged = _deep_merge(existing, patch)
    if isinstance(merged.get("deepseek"), dict):
        clear_key = bool(params.get("clearApiKey", False))
        new_key = str(merged["deepseek"].get("api_key") or "").strip()
        if clear_key:
            merged["deepseek"]["api_key"] = ""
        elif not new_key and existing_key:
            merged["deepseek"]["api_key"] = existing_key

    # Keep db_path aligned unless explicitly overridden
    if not merged.get("db_path"):
        merged["db_path"] = str(db_path)

    # Validate strictly via Pydantic Config before touching disk
    try:
        validated = Config(**merged)
    except Exception as exc:
        return {"ok": False, "error": f"配置校验失败：{exc}"}

    dump_data = validated.model_dump()
    header = (
        "# 叙界记忆 · 海马体内核配置（由 DSH 设置页自动维护）\n"
        f"# 更新时间：{datetime.now():%Y-%m-%d %H:%M:%S}\n\n"
    )
    yaml_text = header + yaml.safe_dump(
        dump_data,
        allow_unicode=True,
        sort_keys=False,
        default_flow_style=False,
    )
    _atomic_write_text(cfg_path, yaml_text)
    res = _sanitize_config_for_ui(validated, cfg_path)
    res["saved"] = True
    return res


def handle_config_reset(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    keep_key = bool(params.get("keepApiKey", True))
    existing_key = ""
    if keep_key and cfg_path.exists():
        try:
            loaded = yaml.safe_load(cfg_path.read_text(encoding="utf-8")) or {}
            if isinstance(loaded, dict) and isinstance(loaded.get("deepseek"), dict):
                existing_key = str(loaded["deepseek"].get("api_key") or "")
        except Exception:
            existing_key = ""
    fresh = Config(db_path=str(db_path))
    if existing_key:
        fresh.deepseek.api_key = existing_key
    yaml_text = (
        "# 叙界记忆 · 默认配置（已恢复默认）\n"
        f"# 更新时间：{datetime.now():%Y-%m-%d %H:%M:%S}\n\n"
        + yaml.safe_dump(
            fresh.model_dump(),
            allow_unicode=True,
            sort_keys=False,
            default_flow_style=False,
        )
    )
    _atomic_write_text(cfg_path, yaml_text)
    res = _sanitize_config_for_ui(fresh, cfg_path)
    res["reset"] = True
    return res


def handle_persona_get(db_path: Path, cfg_path: Path, _params: dict[str, Any]) -> dict[str, Any]:
    cfg = _load_cfg(db_path, cfg_path)
    p = _persona_path(db_path)
    exists = p.exists()
    text = p.read_text(encoding="utf-8") if exists else DEFAULT_PERSONA
    return {
        "ok": True,
        "path": str(p),
        "exists": exists,
        "text": text,
        "tokens": int(estimate_tokens(text)),
        "limit": int(cfg.pack.persona_tokens),
    }


def handle_persona_save(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    text = str(params.get("text") or "")
    if len(text) > 32_000:
        return {"ok": False, "error": "人设文本过长（最多 32000 字符）"}
    cfg = _load_cfg(db_path, cfg_path)
    p = _persona_path(db_path)
    _atomic_write_text(p, text)
    return {
        "ok": True,
        "path": str(p),
        "exists": True,
        "tokens": int(estimate_tokens(text)),
        "limit": int(cfg.pack.persona_tokens),
    }


def handle_remember(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    text = str(params.get("text") or "").strip()
    if not text:
        return {"ok": False, "error": "记忆内容不能为空"}
    summary = str(params.get("summary") or "").strip() or text[:80]
    keywords = str(params.get("keywords") or "").strip()
    session = str(params.get("session") or "main").strip() or "main"
    pinned = bool(params.get("pinned", False))
    try:
        weight = float(params.get("weight", 0.85 if pinned else 0.72))
    except (TypeError, ValueError):
        weight = 0.75
    weight = max(0.05, min(1.0, weight))

    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        now = int(time.time())
        eid = store.add_event(
            session=session,
            event_time=now,
            tier=1 if pinned or weight >= cfg.weight.hot else 2,
            weight=weight,
            keywords=keywords,
            summary=summary,
            raw=text,
            source="user",
            kind="event",
            pinned=pinned,
        )
        return {"ok": True, "id": eid, "session": session, "pinned": pinned}
    finally:
        store.close()


def handle_pin(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    try:
        event_id = int(params["id"])
    except (KeyError, TypeError, ValueError):
        return {"ok": False, "error": "缺少合法的事件 id"}
    pinned = bool(params.get("pinned", True))
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        state = store.set_pinned(event_id, pinned)
        return {"ok": True, "id": event_id, "pinned": state}
    finally:
        store.close()


def handle_update_event(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    try:
        event_id = int(params["id"])
    except (KeyError, TypeError, ValueError):
        return {"ok": False, "error": "缺少合法的事件 id"}
    summary = params.get("summary")
    keywords = params.get("keywords")
    if summary is None and keywords is None:
        return {"ok": False, "error": "请提供要修改的 summary 或 keywords"}
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        ev = store.get_event(event_id)
        if not ev:
            return {"ok": False, "error": f"事件 #{event_id} 不存在"}
        new_summary = str(summary).strip() if summary is not None else ev.summary
        new_keywords = str(keywords).strip() if keywords is not None else ev.keywords
        if not new_summary:
            return {"ok": False, "error": "摘要不能为空"}
        with store.tx():
            store.conn.execute(
                "UPDATE events SET summary = ?, keywords = ? WHERE id = ?",
                (new_summary, new_keywords, event_id),
            )
            # Keep kw_index aligned if present
            try:
                store.conn.execute("DELETE FROM kw_index WHERE event_id = ?", (event_id,))
                for kw in {w.strip().lower() for w in new_keywords.split() if w.strip()}:
                    store.conn.execute(
                        "INSERT OR IGNORE INTO kw_index(kw, event_id) VALUES (?, ?)",
                        (kw, event_id),
                    )
            except sqlite3.OperationalError:
                pass
        return {"ok": True, "id": event_id, "summary": new_summary, "keywords": new_keywords}
    finally:
        store.close()


def handle_delete_event(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    try:
        event_id = int(params["id"])
    except (KeyError, TypeError, ValueError):
        return {"ok": False, "error": "缺少合法的事件 id"}
    hard = bool(params.get("hard", False))
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        if hard:
            deleted = store.delete_event(event_id)
            return {"ok": deleted, "id": event_id, "mode": "deleted",
                    **({} if deleted else {"error": f"事件 #{event_id} 不存在"})}
        with store.tx():
            cur = store.conn.execute(
                "UPDATE events SET archived = 1, pinned = 0 WHERE id = ?",
                (event_id,),
            )
        if cur.rowcount == 0:
            return {"ok": False, "error": f"事件 #{event_id} 不存在"}
        return {"ok": True, "id": event_id, "mode": "archived"}
    finally:
        store.close()


def handle_resolve_doubt(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    try:
        doubt_id = int(params["id"])
    except (KeyError, TypeError, ValueError):
        return {"ok": False, "error": "缺少合法的存疑 id"}
    answer = str(params.get("answer") or "").strip()
    session = str(params.get("session") or "main").strip() or "main"
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        ok = store.resolve_doubt(doubt_id)
        if not ok:
            return {"ok": False, "error": f"存疑 #{doubt_id} 不存在或已解决"}
        created_event_id = None
        if answer:
            now = int(time.time())
            created_event_id = store.add_event(
                session=session,
                event_time=now,
                tier=1,
                weight=0.78,
                keywords="",
                summary=answer[:80],
                raw=answer,
                source="user",
                kind="event",
                pinned=False,
            )
        return {"ok": True, "id": doubt_id, "eventId": created_event_id}
    finally:
        store.close()


def handle_merge_entities(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    try:
        src_id = int(params["srcId"])
        dst_id = int(params["dstId"])
    except (KeyError, TypeError, ValueError):
        return {"ok": False, "error": "需要合法的 srcId 与 dstId"}
    if src_id == dst_id:
        return {"ok": False, "error": "源实体与目标实体不能相同"}
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        rep = store.merge_entities(src_id, dst_id)
        return {"ok": True, "srcId": src_id, "dstId": dst_id, "moved": rep}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    finally:
        store.close()


def handle_forget_entity(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    try:
        entity_id = int(params["id"])
    except (KeyError, TypeError, ValueError):
        return {"ok": False, "error": "缺少合法的实体 id"}
    archive_events = bool(params.get("archiveEvents", True))
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        ent = store.get_entity(entity_id)
        if not ent:
            return {"ok": False, "error": f"实体 #{entity_id} 不存在"}
        now = int(time.time())
        archived_count = 0
        with store.tx():
            facts_del = store.conn.execute(
                "DELETE FROM facts WHERE entity_id = ?", (entity_id,)
            ).rowcount
            traits_del = store.conn.execute(
                "DELETE FROM card_traits WHERE entity_id = ?", (entity_id,)
            ).rowcount
            if archive_events:
                ev_rows = store.conn.execute(
                    "SELECT event_id FROM event_entities WHERE entity_id = ?",
                    (entity_id,),
                ).fetchall()
                ev_ids = [int(r["event_id"]) for r in ev_rows]
                if ev_ids:
                    marks = ",".join("?" * len(ev_ids))
                    archived_count = store.conn.execute(
                        f"UPDATE events SET archived = 1, pinned = 0 WHERE id IN ({marks})",
                        tuple(ev_ids),
                    ).rowcount
            store.conn.execute("DELETE FROM event_entities WHERE entity_id = ?", (entity_id,))
            store.conn.execute(
                "UPDATE entities SET merged_into = -1, last_seen = ? WHERE id = ?",
                (now, entity_id),
            )
        return {
            "ok": True,
            "id": entity_id,
            "canonical": ent.canonical,
            "factsDeleted": facts_del,
            "traitsDeleted": traits_del,
            "eventsArchived": archived_count,
        }
    finally:
        store.close()


def handle_recall_test(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    query = str(params.get("query") or "").strip()
    if not query:
        return {"ok": False, "error": "请输入要模拟的查询语句"}
    session = str(params.get("session") or "").strip()
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        sessions = store.list_sessions()
        if not session:
            session = sessions[0] if sessions else "main"

        t0 = time.perf_counter()
        l2 = l2_search(store, session, query, tz=cfg.timezone)
        summary_explain = explain_rank(l2)
        items = []
        for it in l2.items:
            ev = it.event
            items.append({
                "id": ev.id,
                "summary": ev.summary or (ev.raw or "")[:120],
                "keywords": ev.keywords or "",
                "tier": {1: "hot", 2: "warm", 3: "cold"}.get(int(ev.tier), "warm"),
                "weight": round(float(ev.weight or 0.0), 3),
                "pinned": bool(ev.pinned),
                "score": round(float(it.score), 4),
                "kwHit": int(it.kw_hit),
                "matched": list(it.matched),
                "tokens": int(it.total_tokens),
            })

        pres = pack_context(store, session, query, cfg=cfg, degrade=False)
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
        blocks = [
            {"name": b.name, "tokens": int(b.tokens), "text": b.text}
            for b in getattr(pres, "blocks", [])
        ]
        return {
            "ok": True,
            "session": session,
            "sessions": sessions,
            "elapsedMs": elapsed_ms,
            "candidates": int(l2.candidates),
            "matched": int(l2.matched),
            "degraded": str(l2.degraded or ""),
            "explain": summary_explain,
            "items": items,
            "packedText": pres.text,
            "totalTokens": int(pres.total_tokens),
            "blocks": blocks,
            "trigger": pres.trigger.reason if pres.trigger else "",
        }
    finally:
        store.close()


def handle_budget_status(db_path: Path, cfg_path: Path, _params: dict[str, Any]) -> dict[str, Any]:
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        st = budget_mod.check(store, cfg)
        runs = store.run_stats()
        return {
            "ok": True,
            "day": st.day,
            "limit": int(st.limit),
            "used": int(st.used),
            "chatTokens": int(st.chat_tokens),
            "extractTokens": int(st.extract_tokens),
            "left": int(st.left),
            "pct": round(float(st.pct), 1),
            "over": bool(st.over),
            "degraded": bool(st.degraded),
            "onExceed": st.on_exceed,
            "resetAt": int(st.reset_at),
            "cacheHitRate": round(float(runs.get("cache_hit_rate", 0.0)) * 100, 1),
            "totalCost": round(float(runs.get("cost", 0.0)), 4),
            "extractRuns": int(runs.get("total", 0)),
            "extractSuccessRate": round(float(runs.get("success_rate", 0.0)) * 100, 1),
        }
    finally:
        store.close()


def handle_budget_reset(db_path: Path, cfg_path: Path, _params: dict[str, Any]) -> dict[str, Any]:
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        ts = budget_mod.reset(store)
        return {"ok": True, "resetAt": int(ts)}
    finally:
        store.close()


def handle_doctor(db_path: Path, cfg_path: Path, _params: dict[str, Any]) -> dict[str, Any]:
    cfg = _load_cfg(db_path, cfg_path)
    checks: list[dict[str, Any]] = []

    db_exists = db_path.exists()
    db_bytes = db_path.stat().st_size if db_exists else 0
    checks.append({
        "name": "记忆数据库",
        "ok": db_exists,
        "detail": f"{db_path} ({round(db_bytes / 1024, 1)} KB)" if db_exists else f"尚未创建：{db_path}",
    })

    trigram_ok = False
    page_stats: dict[str, Any] = {}
    counts: dict[str, int] = {}
    journal_mode = ""
    if db_exists:
        store = _open_store(db_path, cfg)
        try:
            trigram_ok = bool(supports_trigram())
            page_stats = store.page_stats()
            counts = store.counts()
            row = store.conn.execute("PRAGMA journal_mode").fetchone()
            journal_mode = str(row[0]) if row else ""
        finally:
            store.close()

    checks.append({
        "name": "SQLite & FTS5 Trigram",
        "ok": trigram_ok,
        "detail": f"SQLite {sqlite3.sqlite_version} · mode={journal_mode or '-'} · trigram={'支持' if trigram_ok else '不支持'}",
    })
    checks.append({
        "name": "配置文件 config.yaml",
        "ok": True,
        "detail": f"{cfg_path} ({'已自定义' if cfg_path.exists() else '使用内置默认值'})",
    })

    p_path = _persona_path(db_path)
    p_text = p_path.read_text(encoding="utf-8") if p_path.exists() else ""
    p_tok = int(estimate_tokens(p_text)) if p_text else 0
    checks.append({
        "name": "人设文件 persona.md",
        "ok": p_tok <= cfg.pack.persona_tokens,
        "detail": f"{p_tok} / {cfg.pack.persona_tokens} tokens" if p_path.exists() else "未自定义（可选）",
    })

    reclaimable_kb = 0.0
    if page_stats:
        reclaimable_kb = round(
            (page_stats.get("freelist", 0) * page_stats.get("page_size", 4096)) / 1024, 1
        )
        checks.append({
            "name": "磁盘空间与碎片",
            "ok": reclaimable_kb < 2048,
            "detail": f"活数据 {round(page_stats.get('live', 0) / 1024, 1)} KB · 可回收 {reclaimable_kb} KB",
        })

    log_tail = ""
    log_path = db_path.parent / "kernel.log"
    if log_path.exists():
        try:
            lines = log_path.read_text(encoding="utf-8", errors="replace").splitlines()
            log_tail = "\n".join(lines[-30:])
        except OSError:
            log_tail = ""

    return {
        "ok": True,
        "version": HIPPO_VERSION,
        "python": sys.version.split()[0],
        "sqlite": sqlite3.sqlite_version,
        "dbBytes": db_bytes,
        "reclaimableKb": reclaimable_kb,
        "counts": counts,
        "checks": checks,
        "logTail": log_tail,
    }


def handle_vacuum(db_path: Path, cfg_path: Path, _params: dict[str, Any]) -> dict[str, Any]:
    if not db_path.exists():
        return {"ok": False, "error": "数据库不存在"}
    before = db_path.stat().st_size
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        store.conn.execute("VACUUM")
    finally:
        store.close()
    after = db_path.stat().st_size
    return {
        "ok": True,
        "beforeKb": round(before / 1024, 1),
        "afterKb": round(after / 1024, 1),
        "savedKb": round(max(0, before - after) / 1024, 1),
    }


def handle_export(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    fmt = str(params.get("format") or "markdown").lower()
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        events = [dict(r) for r in store.conn.execute(
            "SELECT id, session, event_time, tier, weight, pinned, keywords, summary, raw "
            "FROM events WHERE archived = 0 ORDER BY pinned DESC, event_time DESC LIMIT 500"
        ).fetchall()]
        facts = [dict(r) for r in store.conn.execute(
            "SELECT id, session, key, value, confidence FROM facts "
            "WHERE valid_to IS NULL ORDER BY id DESC LIMIT 500"
        ).fetchall()]
        entities = [dict(r) for r in store.conn.execute(
            "SELECT id, canonical, type, aliases, confidence FROM entities "
            "WHERE merged_into IS NULL ORDER BY last_seen DESC LIMIT 200"
        ).fetchall()]
        doubts = [dict(r) for r in store.conn.execute(
            "SELECT id, session, question, impact, cost FROM doubts "
            "WHERE resolved = 0 AND converted = 0 ORDER BY id DESC LIMIT 100"
        ).fetchall()]
    finally:
        store.close()

    stamp = datetime.now().strftime("%Y%m%d-%H%M")
    if fmt == "json":
        payload = json.dumps(
            {"exported_at": int(time.time()), "version": HIPPO_VERSION,
             "events": events, "facts": facts, "entities": entities, "doubts": doubts},
            ensure_ascii=False, indent=2,
        )
        return {
            "ok": True,
            "filename": f"xujie-memory-{stamp}.json",
            "mime": "application/json; charset=utf-8",
            "content": payload,
        }

    lines = [
        "# 叙界记忆 · 本地回忆录档案",
        "",
        f"> 导出时间：{datetime.now():%Y-%m-%d %H:%M} · 事件 {len(events)} 条 · 事实 {len(facts)} 条 · 人物 {len(entities)} 个",
        "",
    ]
    pinned = [e for e in events if e.get("pinned")]
    if pinned:
        lines.append("## 📌 珍藏记忆（已钉住）")
        lines.append("")
        for e in pinned:
            dt = datetime.fromtimestamp(e["event_time"]).strftime("%Y-%m-%d %H:%M") if e.get("event_time") else "—"
            lines.append(f"- **[{dt}]** {e.get('summary') or (e.get('raw') or '')[:120]}")
        lines.append("")

    if facts:
        lines.append("## 🧩 长期事实")
        lines.append("")
        for f in facts:
            lines.append(f"- **{f['key']}**：{f['value']}")
        lines.append("")

    if entities:
        lines.append("## 👤 人物与实体")
        lines.append("")
        for en in entities:
            alias = f"（别名：{en['aliases']}）" if en.get("aliases") else ""
            lines.append(f"- **{en['canonical']}** · `{en.get('type') or 'person'}`{alias}")
        lines.append("")

    normal = [e for e in events if not e.get("pinned")]
    if normal:
        lines.append("## 🌌 事件时间线")
        lines.append("")
        tier_lbl = {1: "Hot", 2: "Warm", 3: "Cold"}
        for e in normal:
            dt = datetime.fromtimestamp(e["event_time"]).strftime("%Y-%m-%d %H:%M") if e.get("event_time") else "—"
            t = tier_lbl.get(int(e.get("tier") or 2), "Warm")
            lines.append(f"- **[{dt} · {t}]** {e.get('summary') or (e.get('raw') or '')[:120]}")
        lines.append("")

    return {
        "ok": True,
        "filename": f"xujie-memory-{stamp}.md",
        "mime": "text/markdown; charset=utf-8",
        "content": "\n".join(lines),
    }


def handle_vitals(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    session = str(params.get("session") or "").strip()
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        sessions = store.list_sessions()
        target = session or (sessions[0] if sessions else "main")
        aff = store.get_affect(target)
        affect_data = (
            {
                "joy": round(float(aff.joy), 1),
                "sadness": round(float(aff.sadness), 1),
                "anger": round(float(aff.anger), 1),
                "fear": round(float(aff.fear), 1),
                "disgust": round(float(aff.disgust), 1),
                "surprise": round(float(aff.surprise), 1),
                "updated": int(aff.updated),
            }
            if aff
            else {k: float(v) for k, v in cfg.affect.baseline.items()}
        )
        plans = [dict(r) for r in store.conn.execute(
            "SELECT id, session, content, due_at, recur, fired FROM plans "
            "WHERE fired = 0 ORDER BY due_at ASC LIMIT 30"
        ).fetchall()]
        curiosity = []
        try:
            curiosity = [
                {
                    "id": int(r["id"]),
                    "session": str(r["session"]),
                    "question": str(r["question"]),
                    "status": str(r["status"]),
                    "gapKind": str(r["gap_kind"]),
                }
                for r in store.curiosity_rows(limit=20)
            ]
        except Exception:
            curiosity = []
        return {
            "ok": True,
            "session": target,
            "sessions": sessions,
            "affect": affect_data,
            "plans": plans,
            "curiosity": curiosity,
        }
    finally:
        store.close()


def handle_add_plan(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    content = str(params.get("content") or "").strip()
    if not content:
        return {"ok": False, "error": "计划内容不能为空"}
    session = str(params.get("session") or "main").strip() or "main"
    try:
        due_at = int(params.get("dueAt") or (time.time() + 3600))
    except (TypeError, ValueError):
        due_at = int(time.time() + 3600)
    recur = str(params.get("recur") or "").strip() or None
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        pid = store.add_plan(session=session, content=content, due_at=due_at, recur=recur)
        return {"ok": True, "id": int(pid), "session": session, "dueAt": due_at}
    finally:
        store.close()


def handle_dismiss_plan(db_path: Path, cfg_path: Path, params: dict[str, Any]) -> dict[str, Any]:
    try:
        plan_id = int(params["id"])
    except (KeyError, TypeError, ValueError):
        return {"ok": False, "error": "缺少合法的计划 id"}
    cfg = _load_cfg(db_path, cfg_path)
    store = _open_store(db_path, cfg)
    try:
        store.mark_plan_fired(plan_id, missed=False)
        return {"ok": True, "id": plan_id}
    finally:
        store.close()


ACTIONS = {
    "config_get": handle_config_get,
    "config_save": handle_config_save,
    "config_reset": handle_config_reset,
    "persona_get": handle_persona_get,
    "persona_save": handle_persona_save,
    "remember": handle_remember,
    "pin": handle_pin,
    "update_event": handle_update_event,
    "delete_event": handle_delete_event,
    "resolve_doubt": handle_resolve_doubt,
    "merge_entities": handle_merge_entities,
    "forget_entity": handle_forget_entity,
    "recall_test": handle_recall_test,
    "budget_status": handle_budget_status,
    "budget_reset": handle_budget_reset,
    "doctor": handle_doctor,
    "vacuum": handle_vacuum,
    "export_memories": handle_export,
    "vitals": handle_vitals,
    "add_plan": handle_add_plan,
    "dismiss_plan": handle_dismiss_plan,
}


def main() -> int:
    try:
        raw = sys.stdin.read()
        req = json.loads(raw) if raw.strip() else {}
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"非法 JSON 请求：{exc}"}, ensure_ascii=False))
        return 0

    action = str(req.get("action") or "")
    fn = ACTIONS.get(action)
    if not fn:
        print(json.dumps({"ok": False, "error": f"不支持的操作：{action}"}, ensure_ascii=False))
        return 0

    db_path = Path(str(req.get("dbPath") or "~/.hippo/mem.db")).expanduser()
    cfg_path = _config_path(db_path, str(req.get("configPath") or ""))
    params = req.get("params") if isinstance(req.get("params"), dict) else {}

    try:
        res = fn(db_path, cfg_path, params)
    except Exception as exc:  # noqa: BLE001
        res = {"ok": False, "error": str(exc)}
    print(json.dumps(res, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
