"""Run the upstream DSH kernel with plugin-owned recall routes."""
from __future__ import annotations

import argparse
import os
import threading
import time
import uuid
from pathlib import Path

import uvicorn
from hippo.config import load_config
from hippo.core.rank import explain
from hippo.dsh_kernel import create_kernel
from hippo.dsh_routes import AssembleBody, EventBody, _watch_parent

import xujie_auto as auto
import xujie_eval
import xujie_feedback as fb
from xujie_hybrid import ReviewStore, assemble, policy
from xujie_vectors import SemanticIndex


def preview(store, params, index):
    query = str(params.get("query") or "").strip()
    if not query:
        raise ValueError("请输入模拟问题")
    sessions = fb.sessions(store)
    session = str(params.get("session") or "").strip() or (sessions[0] if sessions else "main")
    t0 = time.perf_counter()
    store.conn.execute("BEGIN")
    try:
        packed, delivered, meta = assemble(store, session, query, index, preview=True)
        ranked = store.ranking
        shown = {i["id"] for i in delivered}
        rows = []
        for item in (ranked.items if ranked is not None else packed.items):
            ev = item.event
            rows.append({
                **meta["details"].get(ev.id, {}), "id": ev.id, "summary": ev.summary or ev.raw[:120],
                "keywords": ev.keywords, "tier": {1: "hot", 2: "warm", 3: "cold"}.get(ev.tier),
                "pinned": bool(ev.pinned), "weight": ev.weight, "score": item.score,
                "kwHit": item.kw_hit, "matched": item.matched, "tokens": item.total_tokens,
                "included": ev.id in shown,
            })
        return {
            "ok": True, "session": session, "sessions": sessions, "query": query[:384],
            "elapsedMs": round((time.perf_counter() - t0) * 1000, 1),
            "candidates": ranked.candidates if ranked is not None else len(rows),
            "matched": ranked.matched if ranked is not None else len(rows),
            "explain": explain(ranked) if ranked is not None else "",
            "degraded": "budget" if packed.degraded else (ranked.degraded if ranked is not None else ""),
            "items": rows, "packedText": packed.text, "totalTokens": packed.total_tokens,
            "blocks": [{"name": b.name, "tokens": b.tokens, "text": b.text} for b in packed.blocks],
            "trigger": packed.trigger.reason if packed.trigger else "",
            "semantic": meta["semantic"], "indexed": meta["indexed"],
        }
    finally:
        store.conn.rollback()


class TrackedEvent(EventBody):
    delivery: str = ""


def create_app(cfg, key="", instance=""):
    options = policy(cfg)
    if options["economy"] or not cfg.extract.enabled:
        key = ""
        # Defense in depth: no credentials in the extraction worker.
        cfg.deepseek.api_key = ""
    app = create_kernel(cfg, api_key=key, instance_id=instance)
    upstream_event = next(route.endpoint for route in app.routes if getattr(route, "path", None) == "/event")
    db = Path(cfg.db_path)
    db.parent.mkdir(parents=True, exist_ok=True)
    with ReviewStore.open(db, cfg) as store:
        fb.init(store)
    index = SemanticIndex(db, options["hybrid"] and options["semantic"])
    index.warm(db)
    replays = xujie_eval.Replays(db, cfg, index)

    @app.post("/v2/event")
    async def track(body: TrackedEvent):
        text, session = body.text, body.session
        if not text.strip():
            return {"ok": True, "skipped": "empty"}
        if not options["economy"]:
            result = await upstream_event(body)
            if not result.get("ok") or result.get("skipped"):
                return result
        reaction = ""
        with ReviewStore.open(db, cfg) as store, store.tx():
            if options["economy"]:
                if len(text.strip()) >= 8 and store.last_turn(session) == (body.role, text):
                    return {"ok": True, "skipped": "duplicate"}
                store.add_turns(session, [(body.role, text, 0)])
            notes_before = store.conn.total_changes
            if body.role == "user":
                reaction = auto.process_user(store, session, text, options,
                                             capture=options["economy"] and cfg.extract.enabled)
            elif options["history"] and options["automatic"] and options["hybrid"]:
                auto.observe_reply(store, session, body.delivery, text)
            added = store.conn.total_changes > notes_before + 1
        if body.role == "user" and added:
            index.refresh()
        if reaction:
            replays.schedule()
        return {"ok": True}

    @app.post("/v2/assemble")
    def live(body: AssembleBody):
        with ReviewStore.open(db, cfg) as store:
            packed, delivered, meta = assemble(store, body.session, body.text, index)
            result = {"ok": True, "text": packed.text, "tokens": packed.total_tokens,
                      "degraded": packed.degraded, "semantic": meta["semantic"]}
            if options["history"] and body.text.strip() and not packed.degraded and auto.safe(body.text):
                result["receipt"] = {"id": str(uuid.uuid4()), "session": body.session,
                                     "query": body.text[:384], "items": delivered,
                                     "tokens": packed.total_tokens, "compact": options["economy"],
                                     "search": meta.get("search", ""), "retry": meta.get("retry", False)}
            return result

    @app.post("/v2/receipt")
    def record(params: dict):
        if not options["history"]:
            return {"ok": False}
        with ReviewStore.open(db, cfg) as store:
            return auto.record(store, params)

    @app.post("/v2/admin")
    def admin(request: dict):
        action = request.get("action")
        params = request.get("params") or {}
        if not isinstance(params, dict):
            return {"ok": False, "error": "参数格式错误"}
        try:
            if action == "refresh_index":
                index.refresh()
                return {"ok": True}
            if action == "retrieval_status":
                return {"ok": True, "options": options, "semantic": index.status, "indexing": index.building,
                        "cacheError": index.cache_error}
            with ReviewStore.open(db, cfg) as store:
                if action == "recall_test":
                    return preview(store, params, index)
                if action == "feedback_set":
                    result = fb.set_vote(store, params)
                    if options["automatic"]:
                        replays.schedule()
                    return result
                if action == "feedback_get":
                    return {**fb.history(store, params), **auto.report(store), "options": options,
                            "semantic": index.status, "indexing": index.building, "cacheError": index.cache_error,
                            "autoEvaluation": replays.latest, "evaluating": replays.running}
                if action == "feedback_undo_auto":
                    result = auto.reset_signal(store, params)
                    if options["automatic"]:
                        replays.schedule()
                    return result
                if action == "feedback_find":
                    return fb.find_events(store, params)
                if action == "evaluate_personal":
                    return xujie_eval.personal(store, index)
        except ValueError as exc:
            return {"ok": False, "error": str(exc)[:160]}
        return {"ok": False, "error": "不支持的操作"}

    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", required=True)
    parser.add_argument("--config", required=True)
    parser.add_argument("--parent-pid", type=int)
    parser.add_argument("--port", type=int, required=True)
    args = parser.parse_args()
    if args.parent_pid:
        threading.Thread(target=_watch_parent, args=(args.parent_pid,), daemon=True).start()
    config = load_config(args.config)
    config.db_path = args.db
    app = create_app(config, os.environ.get("HIPPO_EXTRACT_API_KEY", ""),
                     os.environ.get("HIPPO_KERNEL_INSTANCE", ""))
    uvicorn.run(app, host="127.0.0.1", port=args.port, access_log=False,
                log_level="warning", timeout_keep_alive=75)
