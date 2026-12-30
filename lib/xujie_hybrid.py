"""Query-time fusion for hippo-proxy. All lanes obey the same L1 boundaries."""
from __future__ import annotations

import math
import re
import time
import unicodedata
from collections import Counter
from dataclasses import replace
from importlib import import_module

from hippo.core import budget
from hippo.core.lexicon import query_tokens
from hippo.core.rank import L2Result, MemoryItem, clip_tokens, l2_search
from hippo.core.retrieve import l1_candidates, parse_query
from hippo.core.store import Store
from hippo.core.synonyms import expand, to_simplified
from hippo.core.turns import estimate_tokens

import xujie_feedback as feedback
import xujie_auto as auto
from xujie_terms import concepts
from xujie_vectors import document_text

pack_module = import_module("hippo.core.pack")
STOP = set("我 你 他 她 的 了 呢 吗 什么 怎么 哪里 为什么 时候 还有 那个 这个 以前 之前 我的 上次 是什么 多少 有没有 哪个 可以 用户 自己 大约 需要 哪种 谁在 怎样 有没有 可以 那个 多少".split())
WORDS = re.compile(r"[a-z0-9]+(?:[.#+_/-][a-z0-9]+)*|[\u3400-\u9fff]+")


def terms(text):
    tokens = set()
    for part in WORDS.findall(unicodedata.normalize("NFKC", text).casefold()):
        if part.isascii():
            if len(part) > 1 or part.isdigit():
                tokens.add(part)
        else:
            for n in (2, 3):
                tokens.update(part[i:i+n] for i in range(len(part) - n + 1))
    return tokens - STOP


def affinity(query, prior):
    if feedback.normalize(query[:384]) == feedback.normalize(prior):
        return 1.
    a, b = terms(query), terms(prior)
    if len(a & b) < 2:
        return 0.
    return min(.96, len(a & b) / math.sqrt(len(a) * len(b)))


def policy(cfg):
    opts = getattr(cfg, "xujie", {})
    if not isinstance(opts, dict):
        opts = {}
    result = {k: opts.get(k, v) is not False for k, v in feedback.DEFAULTS.items() if type(v) is bool}
    value = opts.get("prompt_tokens")
    result["prompt_tokens"] = min(600, max(0, value)) if type(value) is int else feedback.DEFAULTS["prompt_tokens"]
    return result


class ReviewStore(Store):
    """Filters are also applied to pinned and raw fallback blocks, not just D."""
    blocked = frozenset()
    ranking = None
    active = False

    def list_pinned(self, *args, **kwargs):
        return [e for e in super().list_pinned(*args, **kwargs) if e.id not in self.blocked]

    def highlight_events(self, *args, **kwargs):
        # The v1 'recent' block otherwise injects up to six unrelated events
        # independently of ranking. Explicit pins and durable facts stay intact.
        if self.active:
            return []
        return [e for e in super().highlight_events(*args, **kwargs) if e.id not in self.blocked]


    def set_state(self, session, key, value):
        # Capture IDs on the same connection that actually produced the prompt.
        # Reading them back later can pick up a concurrent request's state.
        if key == "last_pack_ids":
            self.delivered = [int(i) for i in value.split() if i.isdigit()]
        super().set_state(session, key, value)

    def filter_by_min_weight(self, session, ids, floor):
        kept = []
        for i in range(0, len(ids), 400):
            kept.extend(super().filter_by_min_weight(session, ids[i:i+400], floor))
        return kept

    def list_facts(self, *args, **kwargs):
        return [(fact, who) for fact, who in super().list_facts(*args, **kwargs)
                if fact.source_event not in self.blocked]

    def list_facts_cross(self, *args, **kwargs):
        rows = super().list_facts_cross(*args, **kwargs)
        if not self.active:
            return rows
        # A directly linked fact can be shared even when events are scoped.
        wrong = {r[0] for r in self.conn.execute(
            "SELECT event_id FROM xujie_feedback WHERE label='wrong'")}
        excluded = wrong | self.blocked
        return [(f, who) for f, who in rows if f.source_event not in excluded]


def _prior_votes(query, labels, index, full):
    """Prefer the closest, then the latest explicit vote. Never learn from silence."""
    active = [v for v in labels if v["label"] != "wrong"]
    questions = list(dict.fromkeys(v["query"] for v in active))[:128]
    related = {}
    if index and questions:
        related, _ = index.scores(query, dict(enumerate(questions)), full=full)
    semantic = {questions[i]: score for i, score in related.items()}
    effective = {}
    for v in active:
        prior = v["query"]
        # Similar wording with conflicting numbers often refers to different
        # orders, projects or dates. Avoid transferring votes in that case.
        if re.findall(r"\d+", query) != re.findall(r"\d+", prior):
            continue
        similarity = affinity(query, prior)
        meaning = semantic.get(prior, 0.)
        if meaning >= .84:
            similarity = max(similarity, min(.94, meaning))
        if similarity >= .62 and similarity > effective.get(v["event_id"], (0, ""))[0]:
            effective[v["event_id"]] = (similarity, v["label"])
    return effective


def _candidates(store, session, parsed, query, effective, blocked, index, full):
    # A weight-only cutoff can permanently hide an old low-weight event, even
    # after the user has explicitly marked it as missed. Collect eligible IDs
    # first, keep the configured heavy ranking cap, and diversify only on overflow.
    cfg = store.cfg
    cap = max(1, cfg.retrieve.max_candidates)
    pool = l1_candidates(store, session, parsed, cap=2**31-1, tz=cfg.timezone).event_ids
    pool = [eid for eid in pool if eid not in blocked]
    if len(pool) <= cap:
        return pool
    eligible = set(pool)
    seeds = [i for i, (sim, label) in sorted(effective.items(), key=lambda p: -p[1][0])
             if i in eligible and label in ("missed", "useful")]
    words = list(dict.fromkeys([*expand(query), *query_tokens(query)]))[:64]
    exact = store.kw_search(session, words, limit=40, candidates=pool,
                            include_historical=parsed.include_historical)
    sparse = [e.id for e, _, _ in exact]
    sparse.extend(i for i, _ in store.fts_search_tokens(words, candidates=pool))
    semantic = []
    if index and index.status == "ready":
        count = min(80, max(1, cap // 3))
        semantic = index.top_events(store, session, query, pool, count)
        if semantic is None:
            # An in-memory fallback keeps a large archive from stalling an
            # interactive prompt. Keyword search and explicit votes span all IDs.
            docs = {}
            window = sorted(pool, reverse=True)[:4096]
            for i in range(0, len(window), 400):
                chunk = window[i:i+400]
                for row in store.conn.execute(
                        "SELECT id,summary,substr(raw,1,160),keywords FROM events WHERE id IN ("
                        + ",".join("?" * len(chunk)) + ") ORDER BY id DESC", chunk):
                    docs[row[0]] = document_text(*row[1:])
            scores, _ = index.scores(query, docs, full=full)
            semantic = sorted(scores, key=scores.get, reverse=True)[:min(80, max(1, cap // 3))]
    return list(dict.fromkeys(seeds + semantic + sparse + pool))[:cap]


def rank(store, session, query, index=None, *, labels=None, full=False, learn=True, skip=(), automatic=False):
    started = time.perf_counter()
    cfg = store.cfg
    query = to_simplified(query[:2000])
    parsed = parse_query(query, session, store, tz=cfg.timezone)
    if labels is None:
        labels = feedback.votes(store, session) if learn else []
    blocked = {v["event_id"] for v in labels if v["label"] == "wrong"}
    effective = _prior_votes(query, labels, index, full)
    blocked.update(i for i, (_, label) in effective.items() if label == "irrelevant")
    changes = {}
    if automatic:
        changes, muted = auto.signals(store, session, query, parsed.include_historical)
        blocked.update(i for i in muted if i not in effective)
    blocked.update(skip)
    store.blocked = blocked
    allowed = _candidates(store, session, parsed, query, effective, blocked, index, full)
    old = l2_search(store, session, query, query=parsed, candidates=allowed,
                    use_raw=cfg.retrieve.raw_turns, use_recent=cfg.retrieve.raw_recent, tz=cfg.timezone)
    hits = {it.id: it for it in old.items if it.kw_hit and it.id in allowed}
    events = []
    for i in range(0, len(allowed), 400):
        events.extend(e for e in store.fetch_events(allowed[i:i+400], session,
                      include_historical=parsed.include_historical) if e.kind != "regret")
    docs = {e.id: document_text(e.summary, e.raw, e.keywords) for e in events}
    q = terms(query)
    intent = concepts(query)
    aliases = {s.casefold() for s in expand(query) if len(s) >= 2}
    # Related terms are weak hints. A fuzzy edit in a short Chinese keyword
    # alone can match an unrelated word, so require independent support.
    tokens = {eid: terms(text) for eid, text in docs.items()}
    counts = Counter(t for values in tokens.values() for t in values & q)
    idf = {t: math.log1p((len(events) + .5) / (counts[t] + .5)) for t in q}
    qnorm = max(.01, sum(idf.values()))

    dense, indexed = index.event_scores(store, query, docs, full=full) if index and query else ({}, 0)
    top = sorted(dense.values(), reverse=True)
    head = top[0] if top else 0.
    margin = head - (top[1] if len(top) > 1 else .45)
    semantic_ok = head >= .50 or (head >= .46 and margin >= .04)
    ranked = []
    details = {}
    for event in events:
        eid = event.id
        matched = q & tokens[eid]
        similarity = dense.get(eid, 0.)
        hit = hits.get(eid)
        sim, label = effective.get(eid, (0., ""))
        overlap = sum(idf[t] for t in matched) / qnorm
        shared = len(intent & concepts(docs[eid]))
        alias = any(a in docs[eid].casefold() for a in aliases)
        supported = hit and (matched or alias or any(t.casefold() in query.casefold() for t in hit.matched))
        lexical = min(1., overlap + (.13 if alias else 0.) + (.15 if supported else 0.))
        lexical = min(1., lexical + min(.62, shared * .36))
        strong = any(t.isascii() or len(t) >= 3 for t in matched)
        sparse_ok = strong or overlap >= .25 or len(matched) >= 2
        if shared and (similarity >= .42 or eid not in dense):
            sparse_ok = True
        if similarity >= .45:
            sparse_ok = sparse_ok or bool(supported or len(matched) > 1)
        if eid not in dense and (overlap >= .16 or (alias and matched)):
            sparse_ok = True
        vector_ok = semantic_ok and similarity >= max(.46, head - .075)
        positive = label in ("useful", "missed")
        if not (positive or sparse_ok or vector_ok or changes.get(eid, 0) >= .3):
            continue
        score = .34 * lexical + .07 * (hit.score if supported else 0.) + .035 * event.weight
        sources = []
        if matched or supported:
            sources.append("关键词")
        if alias or shared:
            sources.append("同义词")
        if similarity:
            score += 2.2 * max(0., similarity - .40)
            if vector_ok:
                sources.append("语义")
        if positive:
            score += 1.15 * sim
            sources.append("反馈")
        if eid in changes and not positive:
            score += changes[eid]
            sources.append("对话反馈")
        if parsed.soft_since and event.event_time >= parsed.soft_since:
            score += cfg.rank.w_soft_since
        text = clip_tokens(event.summary or event.raw, cfg.rank.summary_max_tokens)
        item = MemoryItem(event=event, score=round(score, 5), kw_hit=hit.kw_hit if hit else 0,
                          matched=sorted(matched)[:5] or (hit.matched if hit else []),
                          text=text, tokens=estimate_tokens(text), pinned=bool(event.pinned))
        details[eid] = {"id": eid, "score": item.score, "sources": sources,
                        "semantic": round(similarity, 4) if eid in dense else None,
                        "lexical": round(lexical, 4), "label": label}
        ranked.append(item)

    ranked.sort(key=lambda it: (-it.score, -it.event.event_time, -it.id))
    limit = cfg.retrieve.max_summaries
    allowance = int(cfg.pack.memory_tokens * cfg.rank.memory_budget_ratio)
    picked, used = [], 0
    for item in ranked:
        if len(picked) >= limit:
            break
        if used + item.tokens <= allowance:
            picked.append(item)
            used += item.tokens

    # Do not silently reintroduce dismissed evidence via the raw-turn lane.
    excluded = []
    suppressed = list(blocked)
    for i in range(0, len(suppressed), 400):
        excluded.extend(e.raw for e in store.get_events(suppressed[i:i+400]) if e.raw and e.session == session)
    raw = [r for r in old.raw_turns if not any(text in r["text"] or r["text"] in text for text in excluded)]
    raw = [r for r in raw if not any(r["text"] in it.event.raw for it in picked)]
    elapsed = (time.perf_counter() - started) * 1000
    result = L2Result(picked, len(events), len(ranked), used, elapsed, query=parsed,
                      degraded="" if picked else "no_evidence", budget=allowance, raw_turns=raw)
    return result, {"details": details, "indexed": indexed,
                    "semantic": index.status if index else "disabled"}


# hippo-proxy 1.1 exposes pack() but no ranker parameter. Install two dispatch
# hooks once in this plugin's private Python worker. Ordinary Store instances,
# including all upstream routes, always run their original implementations.
def install_hooks():
    if getattr(pack_module, "_xujie_installed", False):
        return
    original_search = pack_module.l2_search
    original_trigger = pack_module.should_retrieve

    def search(store, *args, **kwargs):
        if isinstance(store, ReviewStore) and store.ranking is not None:
            return store.ranking
        return original_search(store, *args, **kwargs)

    def trigger(store, *args, **kwargs):
        result = original_trigger(store, *args, **kwargs)
        if isinstance(store, ReviewStore) and store.ranking is not None and not result.suppressed:
            return replace(result, fire=True, reason="hybrid")
        return result

    pack_module.l2_search = search
    pack_module.should_retrieve = trigger
    pack_module._xujie_installed = True


def assemble(store, session, query, index=None, *, preview=False):
    install_hooks()
    cfg = store.cfg
    options = policy(cfg)
    degraded = budget.check(store, cfg).degraded
    store.delivered = []
    store.blocked = frozenset()
    store.active = options["hybrid"]
    store.ranking = None
    meta = {"details": {}, "semantic": index.status if index else "disabled", "indexed": 0}
    search = auto.plan(store, session, query, options) if store.active else auto.SearchPlan(query)
    if store.active:
        if not degraded and query.strip() and cfg.pack.memory_tokens > 0:
            if (options["semantic"] and index and index.status == "loading"
                    and (not options["economy"] or options["prompt_tokens"] > 0)
                    and not auto.CHITCHAT.match(query.strip())
                    and store.conn.execute("SELECT 1 FROM events WHERE session=? AND archived=0 "
                                           "AND superseded_by IS NULL LIMIT 1", (session,)).fetchone()):
                index.wait_for_encoder()
            store.ranking, meta = rank(
                store, session, search.question, index if options["semantic"] else None,
                automatic=options["automatic"], skip=search.skip)
            if (options["automatic"] and not store.ranking.items and not store.blocked
                    and not store.ranking.query.span and not store.ranking.query.entity_ids):
                focus = auto.subject(search.question)
                if focus:
                    retry, retry_meta = rank(store, session, focus, index if options["semantic"] else None,
                                             automatic=True, skip=search.skip)
                    if retry.items:
                        store.ranking, meta = retry, retry_meta
                        for info in meta["details"].values():
                            info["sources"].append("二次检索")
                        search.retry = True
        else:
            store.ranking = L2Result([], 0, 0, 0, 0, degraded="budget" if query.strip() else "empty")
            store.blocked = {v["event_id"] for v in feedback.votes(store, session) if v["label"] == "wrong"}
    meta.update({"search": search.question[:384], "retry": search.retry})
    if options["economy"]:
        from xujie_compact import compact
        if not store.active:
            store.ranking = l2_search(store, session, query, tz=cfg.timezone) if not degraded else L2Result([], 0, 0, 0, 0)
        return compact(store, session, query, search, options, meta, degraded)
    packed = pack_module.pack(store, session, query, cfg=cfg, degrade=degraded, use_cache=not store.active)
    ids = [] if degraded or not query.strip() else store.delivered
    details = meta["details"]
    delivered = [details.get(i, {"id": i, "score": 0, "sources": ["v1"]}) for i in ids]
    return packed, delivered, meta
