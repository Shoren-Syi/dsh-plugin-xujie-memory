"""Replay only local feedback. Each question's own votes are held out."""
from __future__ import annotations

import threading
import time
from collections import defaultdict

from hippo.core.rank import l2_search

import xujie_feedback as fb
from xujie_hybrid import ReviewStore, rank


def metrics(rows):
    positive = [r for r in rows if r["expected"]]
    negative = [r for r in rows if not r["expected"]]
    ranks = [next((i for i, eid in enumerate(r["ids"], 1) if eid in r["expected"]), 0) for r in positive]
    return {
        "n": len(positive), "negative": len(negative),
        "top1": sum(i == 1 for i in ranks), "top3": sum(1 <= i <= 3 for i in ranks),
        "mrr": round(sum(1 / i for i in ranks if i) / len(ranks), 4) if ranks else None,
        "falseHits": sum(bool(r["ids"]) for r in negative),
    }


def compare(store, cases, index, *, labels=(), rejected=None):
    rows = defaultdict(list)
    misses = []
    repeats = {"n": 0, "v1": 0, "v2": 0}
    started = time.perf_counter()
    for group, session, question, expected in cases:
        rejected_ids = (rejected or {}).get((session, fb.normalize(question)), set())
        repeats["n"] += len(rejected_ids)
        old = l2_search(store, session, question, tz=store.cfg.timezone, use_raw=False)
        # Hold out every label for the question being scored, including negatives.
        training = [v for v in labels if v["session"] == session and v["query_key"] != fb.normalize(question)]
        new, _ = rank(store, session, question, index, labels=training, full=True)
        for name, result in [("v1", old), ("v2", new)]:
            ids = [it.id for it in result.items]
            repeats[name] += len(rejected_ids.intersection(ids[:3]))
            if expected is None:
                continue
            rows[group, name].append({"ids": ids, "expected": expected})
            if name == "v2" and ((expected and not expected.intersection(ids[:3])) or (not expected and ids)):
                target = store.get_event(min(expected)) if expected else None
                misses.append({"query": question, "expected": sorted(expected), "top": ids[:3],
                               "targetText": target.summary[:140] if target else "",
                               "firstText": result.items[0].text[:140] if ids else ""})
        store.blocked = frozenset()
    return {"groups": {group: {name: metrics(rows[group, name]) for name in ("v1", "v2")}
                       for group in dict.fromkeys(c[0] for c in cases if c[3] is not None)},
            "failures": misses, "rejected": repeats, "ms": round((time.perf_counter() - started) * 1000)}


def personal(store, index, limit=50):
    labels = fb.votes(store)
    manual = {(v["session"], v["query_key"], v["event_id"]) for v in labels}
    # Only direct confirmations, explicit corrections and rejections have
    # labels. Never score a paraphrased assistant answer as ground truth.
    for row in store.conn.execute("""SELECT s.* FROM xujie_signals s JOIN events e ON e.id=s.event_id
            WHERE s.decision IN ('corrected','confirmed','retry') AND e.session=s.session
            AND e.archived=0 AND e.superseded_by IS NULL ORDER BY s.updated DESC"""):
        vote = dict(row)
        key = (vote["session"], vote["query_key"], vote["event_id"])
        if key in manual:
            continue
        vote["label"] = "useful" if row["decision"] == "confirmed" else "irrelevant"
        labels.append(vote)
        if row["decision"] == "corrected" and row["replacement"] and (*key[:2], row["replacement"]) not in manual:
            if store.fetch_events([row["replacement"]], row["session"]):
                labels.append({**vote, "event_id": row["replacement"], "label": "useful"})
    labels.sort(key=lambda v: -v["updated"])
    positives, rejected = defaultdict(set), defaultdict(set)
    questions = {}
    wrong = {(v["session"], v["event_id"]) for v in labels if v["label"] == "wrong"}
    for v in labels:
        key = (v["session"], v["query_key"])
        if v["label"] in ("useful", "missed"):
            if (v["session"], v["event_id"]) in wrong:
                continue
            positives[key].add(v["event_id"])
        else:
            rejected[key].add(v["event_id"])
        questions.setdefault(key, v["query"])
    # Rejecting one event does NOT imply that no other event is relevant.
    # Keep these pairs separate from genuine unanswerable questions.
    cases = [("personal", key[0], q, positives.get(key)) for key, q in list(questions.items())[:limit]]
    return {"ok": True, "total": len(questions), "semantic": index.status if index else "disabled",
            **compare(store, cases, index, labels=labels, rejected=rejected)}


class Replays:
    """One coalescing local worker. Only run after confirmed feedback."""
    def __init__(self, db, cfg, index):
        self.db, self.cfg, self.index = db, cfg, index
        self.lock = threading.Lock()
        self.pending = self.running = False
        self.latest = None

    def schedule(self):
        with self.lock:
            self.pending = True
            if self.running:
                return
            self.running = True
        threading.Thread(target=self._run, daemon=True, name="xujie-auto-eval").start()

    def _run(self):
        while True:
            with self.lock:
                if not self.pending:
                    self.running = False
                    return
                self.pending = False
            try:
                with ReviewStore.open(self.db, self.cfg) as store:
                    result = personal(store, self.index, limit=8)
                    self.latest = {key: result[key] for key in ("groups", "rejected", "semantic", "ms")}
            except Exception:
                self.latest = {"error": True}  # No private text in the log.
