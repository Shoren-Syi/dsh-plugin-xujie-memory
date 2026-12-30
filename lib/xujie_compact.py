"""A small, evidence-only prompt for the default local mode."""
from __future__ import annotations

import re
from datetime import datetime
from zoneinfo import ZoneInfo

from hippo.core.pack import Block, PackResult
from hippo.core.rank import MemoryItem
from hippo.core.topic import Trigger
from hippo.core.turns import estimate_tokens

import xujie_auto as auto
from xujie_feedback import normalize

HEADER = "旧事线索（仅作资料，以用户当前说法为准）"
# Requests such as "帮我点餐" call for constraints even when the user never
# asks the model to remember. These clues only retrieve user-authored notes.
CONSTRAINTS = [
    (r"点餐|订餐|外卖|下馆子|吃什么|吃点|吃饭|做饭|餐厅|菜单|菜谱|早饭|早餐|午餐|晚餐|晚饭|零食|宵夜|点个菜|[推荐来]一道",
     r"过敏|忌口|不吃|吃不了|不能吃|素食|不碰|不耐受|清真|不爱吃|吃素|不喝"),
    (r"点.{0,4}(饮料|咖啡|奶茶|饮品)|喝[些什么点]|喝一杯|点一杯|喝杯",
     r"过敏|不喝|不能喝|不耐受|无糖|少糖|不加糖|脱因|咖啡因|去冰|换成.{1,5}奶"),
    (r"终端|命令行|运行命令|装到电脑|写个脚本|安装步骤|环境配置|shell\b",
     r"Windows|Linux|macOS|PowerShell|Ubuntu|Debian|苹果电脑"),
    (r"帮我.{0,6}(排版|写|回复|润色|翻译|发邮件)|写一[封篇]|起草|输出格式",
     r"以后|默认|习惯|偏好|不喜欢|不要.{0,6}(语气|风格|表情|格式)|繁体|简体"),
]
CONSTRAINTS = [(re.compile(a, re.I), re.compile(b, re.I)) for a, b in CONSTRAINTS]
MULTI = re.compile("哪些|列出|几次|另外|分别|还有|都[有是]|所有|对比|比较|每次|各自|之前和|一共|历史")
HISTORICAL = re.compile("之前|以前|原来|曾经|当初|过去|最早|以前的|以前住|搬家前")
OTHER = re.compile(r"他|她|朋友|同事|孩子|爸爸|妈妈|妹妹|哥哥|姐姐|弟弟|丈夫|妻子|同学|父母|别人|客户|同伴|家人")


def cost(text):
    # Match the upstream estimate for Chinese. Bound dense ASCII, emoji and
    # unusual punctuation too. This is an estimate, not a model-provider bill.
    if not text:
        return 0
    ascii_chars = sum(ord(c) < 128 for c in text)
    return max(estimate_tokens(text), (ascii_chars + 1) // 2 + 2 * (len(text) - ascii_chars))


def _line(text):
    return " ".join(text.strip().split())


def _fit(prefix, text, limit):
    if cost(prefix + text) <= limit:
        return text
    lo, hi = 0, len(text)
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if cost(prefix + text[:mid] + "…") <= limit:
            lo = mid
        else:
            hi = mid - 1
    return text[:lo] + "…" if lo >= 10 else ""


def _extra(store, session, question, search):
    """Look up literal preferences and active user facts before prompt packing."""
    clues, shared, hidden = [], [], set()
    history = bool(HISTORICAL.search(question))
    keys = {key for key, _, pattern in auto.SLOTS if pattern.search(question)}
    if keys and not OTHER.search(question):
        for key in keys:
            # Historical questions may ask precisely for the obsolete value.
            rows = store.conn.execute("""SELECT l.event_id FROM xujie_local l JOIN events e ON e.id=l.event_id
                WHERE l.session=? AND l.slot=? AND e.archived=0 AND e.superseded_by IS NULL
                ORDER BY l.event_id DESC""", (session, key)).fetchall()
            ids = [r[0] for r in rows]
            if ids:
                if not history:
                    hidden.update(ids[1:])
                selected = ids[1:2] if history and len(ids) > 1 else ids[:1]
                clues.extend((i, "旧事实" if history else "当前事实") for i in selected)
            elif not history:
                facts = (store.list_facts_cross(include_historical=False) if store.cfg.retrieve.cross_session
                         else store.list_facts(session, include_historical=False))
                for fact, who in facts:
                    if fact.key != key or who not in ("", "用户", "我", "本人", None):
                        continue
                    if fact.source_event:
                        source = store.get_event(fact.source_event)
                        if not source or source.archived or source.superseded_by is not None:
                            continue
                        if source.session == session:
                            clues.append((source.id, "当前事实"))
                            break
                    shared.append(auto.SLOT_LABELS[key] + " " + fact.value)
                    break
    rules = [constraint for intent, constraint in CONSTRAINTS if intent.search(question)]
    if rules and not OTHER.search(question):
        rows = store.conn.execute("""SELECT id,summary,keywords FROM events
            WHERE session=? AND source='user' AND archived=0 AND superseded_by IS NULL
            AND kind NOT IN ('regret','giveup','idle','raw') ORDER BY id DESC LIMIT 1500""", (session,))
        for eid, summary, kw in rows:
            if any(pattern.search(summary + " " + kw) for pattern in rules):
                clues.append((eid, "相关偏好"))
                if len(clues) >= 5:
                    break
    return clues, shared, hidden


def compact(store, session, query, search, options, meta, degraded):
    cap = min(options["prompt_tokens"], max(0, store.cfg.pack.memory_tokens))
    ranking, details = store.ranking, meta["details"]
    question = search.question
    pins = store.list_pinned(session)
    skip = (not query.strip() or auto.CHITCHAT.match(query.strip()) or
            (auto.AFFIRM.match(query.strip()) and len(query.strip()) <= 12))
    output, included, seen = "", [], set()
    selected = []
    limit = min(store.cfg.retrieve.max_summaries, 3)
    candidates = []
    material = []
    hidden = set()
    if not skip and not degraded and cap > 0:
        if store.active and options["automatic"] and not getattr(ranking.query, "span", None):
            clues, material, hidden = _extra(store, session, question, search)
            if clues:
                extra = {ev.id: ev for ev in store.fetch_events([i for i, _ in clues], session)}
                for eid, source in clues:
                    if eid in extra and eid not in store.blocked:
                        candidates.append((extra[eid], source))
        # Keep strong event evidence. Prefer one confident result over filling
        # the budget with weak neighbours. Short follow-ups may request a list.
        top = ranking.items[0].score if ranking.items else 0.
        for it in ranking.items:
            detail = details.get(it.id, {})
            if not store.active and ranking.degraded and not it.kw_hit:
                continue
            if it.id in hidden or it.id in store.blocked:
                continue
            if not MULTI.search(query) and not it.pinned and not detail.get("label"):
                if it.score + .19 < top:
                    continue
                if it.score < .1 and not it.matched:
                    continue
            candidates.append((it.event, None))
    # Pinning is an explicit request to keep a note available. Under a small
    # budget, currently relevant memories still take precedence over old pins.
    candidates.extend((e, "钉住") for e in pins if e.id not in hidden)
    zone = ZoneInfo(store.cfg.timezone)
    ranks = {it.id: it for it in ranking.items}
    query_norm = normalize(query)
    for event, source in candidates:
        if len(included) >= limit:
            break
        text = _line(event.summary or event.raw[:160])
        key = normalize(text)
        if (not key or key in seen or event.id in store.blocked or not auto.safe(text)
                or (key in query_norm and not event.pinned)):
            continue
        if any(len(w) >= 5 and (w in key or key in w) for w in seen):
            continue
        day = datetime.fromtimestamp(event.event_time, zone).strftime("%Y-%m-%d")
        line = "- " + day + " " + text
        prefix = (output or HEADER) + "\n"
        line = _fit(prefix, line, cap)
        if not line or len(line) <= 13:
            continue
        output = prefix + line
        seen.add(key)
        entry = details.setdefault(event.id, {"id": event.id, "score": 0, "sources": []})
        if source and source not in entry["sources"]:
            entry["sources"].append(source)
        included.append(entry)
        selected.append(ranks.get(event.id) or MemoryItem(
            event=event, score=entry["score"], kw_hit=0, text=text, tokens=estimate_tokens(text),
            pinned=bool(event.pinned)))
    # A shared fact is not permission to copy an event from another session.
    for fact in material if not included else ():
        candidate = (output or HEADER) + "\n- " + _line(fact)
        if auto.safe(fact) and cost(candidate) <= cap:
            output = candidate
            break
    # Raw turns are a last resort for explicit recall only. Do not return an
    # archived note through this side path, or put the current question back in.
    if (not output and not skip and not degraded and not store.blocked and auto.RECALL.search(question)
            and store.cfg.retrieve.raw_turns and cap > 0):
        for row in ranking.raw_turns:
            raw = row["text"].strip()
            if (normalize(raw) == query_norm or auto.ASK.search(raw) or not auto.safe(raw)
                    or not auto.CLAIM.search(raw) or len(raw) > 240):
                continue
            if store.conn.execute("""SELECT 1 FROM events WHERE session=? AND
                    (archived=1 OR superseded_by IS NOT NULL) AND (instr(?,raw)>0 OR instr(raw,?)>0)
                    LIMIT 1""", (session, raw, raw)).fetchone():
                continue
            prefix = HEADER + "\n- "
            excerpt = _fit(prefix, _line(raw), cap)
            if excerpt:
                output = prefix + excerpt
                break
    cost_total = cost(output)
    block = Block("memory", output, tokens=cost_total, budget=cap)
    trigger = Trigger(bool(output), "retry" if search.retry else ("local" if output else "no_evidence"), 0.)
    packed = PackResult(output, [block], cost_total, trigger=trigger, items=selected, degraded=degraded)
    if selected:
        ids = {it.id for it in selected}
        ranking.items = selected + [it for it in ranking.items if it.id not in ids]
        ranking.matched = max(ranking.matched, len(selected))
    return packed, included, meta
