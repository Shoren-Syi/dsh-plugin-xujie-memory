"""Local feedback and short-lived receipts for the DSH adapter.

No implicit negative labels. Each explicit (session, query, event) vote is
idempotent and reversible. A 'wrong' label quarantines that event in its session.
"""
from __future__ import annotations

import json
import re
import time
import unicodedata

DEFAULTS = {"hybrid": True, "semantic": True, "history": True, "automatic": True, "economy": True, "prompt_tokens": 200}
VOTES = {"useful", "irrelevant", "wrong", "missed"}
CACHE_KEYS = ("last_pack_d", "last_pack_ids", "last_pack_keywords", "last_pack_entities", "last_retrieve_turn")


def normalize(text):
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", text).casefold())


def init(store):
    store.conn.execute("""CREATE TABLE IF NOT EXISTS xujie_feedback (
        session TEXT NOT NULL, query TEXT NOT NULL, query_key TEXT NOT NULL,
        event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        label TEXT NOT NULL, updated INTEGER NOT NULL,
        PRIMARY KEY(session, query_key, event_id))""")
    store.conn.execute("""CREATE TABLE IF NOT EXISTS xujie_receipts (
        id TEXT PRIMARY KEY, session TEXT NOT NULL, query TEXT NOT NULL,
        items TEXT NOT NULL, created INTEGER NOT NULL)""")
    store.conn.execute("CREATE INDEX IF NOT EXISTS xujie_quarantine ON xujie_feedback(event_id) WHERE label='wrong'")
    store.conn.execute("CREATE INDEX IF NOT EXISTS xujie_latest ON xujie_receipts(created DESC)")
    import xujie_auto
    xujie_auto.init(store)


def invalidate(store, session):
    store.conn.execute(
        "DELETE FROM session_state WHERE session=? AND key IN (?,?,?,?,?)", (session, *CACHE_KEYS))


def edited(store, session, event_id):
    invalidate(store, session)
    if store.conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='xujie_feedback'").fetchone():
        store.conn.execute("DELETE FROM xujie_signals WHERE session=? AND event_id=?", (session, event_id))
        store.conn.execute("DELETE FROM xujie_feedback WHERE session=? AND event_id=? AND label='wrong'",
                           (session, event_id))


def votes(store, session=None):
    sql = """SELECT f.*,e.summary,substr(e.raw,1,140) AS preview
             FROM xujie_feedback f JOIN events e ON e.id=f.event_id AND e.session=f.session
             WHERE e.archived=0 AND e.superseded_by IS NULL"""
    params = ()
    if session is not None:
        sql += " AND f.session=?"
        params = (session,)
    return [dict(row) for row in store.conn.execute(sql + " ORDER BY f.updated DESC", params)]


def set_vote(store, params):
    query = str(params.get("query") or "").strip()[:384]
    key = normalize(query)
    session = str(params.get("session") or "").strip()
    label = params.get("label")
    event_id = params.get("id")
    if not key or not session or type(event_id) is not int or label not in (*VOTES, "clear"):
        raise ValueError("需要有效的会话、问题、记忆编号和反馈类型")
    with store.tx():
        event = store.get_event(event_id)
        if not event or event.session != session or event.archived or event.superseded_by is not None:
            raise ValueError("这条记忆不在当前会话或已经失效")
        if label in ("useful", "missed") and store.conn.execute(
                "SELECT 1 FROM xujie_feedback WHERE session=? AND event_id=? AND label='wrong' AND query_key<>?",
                (session, event_id, key)).fetchone():
            raise ValueError("这条记忆已被标记为记错了，请先改正摘要或在反馈记录中撤销错误标记")
        if label == "clear":
            store.conn.execute("DELETE FROM xujie_feedback WHERE session=? AND query_key=? AND event_id=?",
                               (session, key, event_id))
        else:
            store.conn.execute("""INSERT INTO xujie_feedback(session,query,query_key,event_id,label,updated)
                VALUES(?,?,?,?,?,?) ON CONFLICT(session,query_key,event_id) DO UPDATE SET
                label=excluded.label, updated=excluded.updated, query=excluded.query""",
                (session, query, key, event_id, label, time.time_ns()))
        invalidate(store, session)
    return {"ok": True, "id": event_id, "label": label}


def receipt(store, params):
    session = str(params["session"])[:200]
    query = str(params["query"]).strip()[:384]
    items = [{"id": int(item["id"]), "score": float(item["score"]),
              "sources": [str(x)[:24] for x in item.get("sources", [])[:5]]}
             for item in params["items"][:100]]
    if not normalize(query):
        return {"ok": True}
    with store.tx():
        saved = store.conn.execute("INSERT OR IGNORE INTO xujie_receipts VALUES(?,?,?,?,?)",
                           (str(params["id"])[:64], session, query, json.dumps(items), time.time_ns()))
        store.conn.execute("""DELETE FROM xujie_receipts WHERE id IN
            (SELECT id FROM xujie_receipts ORDER BY created DESC LIMIT -1 OFFSET 100)""")
        store.conn.execute("DELETE FROM xujie_observations WHERE id NOT IN (SELECT id FROM xujie_receipts)")
    return {"ok": True, "recorded": bool(saved.rowcount)}


def sessions(store):
    return [row[0] for row in store.conn.execute(
        "SELECT session, MAX(ts) FROM (SELECT session, ts FROM turns "
        "UNION ALL SELECT session, ingest_time FROM events WHERE archived=0) "
        "GROUP BY session ORDER BY MAX(ts) DESC, session LIMIT 100")]


def history(store, params):
    if params.get("clearHistory") is True:
        with store.tx():
            store.conn.execute("DELETE FROM xujie_observations")
            store.conn.execute("DELETE FROM xujie_receipts")
    recent = []
    for row in store.conn.execute("SELECT * FROM xujie_receipts ORDER BY created DESC LIMIT 100"):
        items = json.loads(row["items"])
        by_id = {e.id: e for e in store.fetch_events([x["id"] for x in items], row["session"])}
        visible = [{**x, "summary": (by_id[x["id"]].summary or by_id[x["id"]].raw)[:180]}
                   for x in items if x["id"] in by_id]
        recent.append({"session": row["session"], "query": row["query"], "items": visible,
                       "created": row["created"] // 1_000_000})
    labels = [{"query": v["query"], "session": v["session"], "label": v["label"],
               "id": v["event_id"], "summary": (v["summary"] or v["preview"])[:180]}
              for v in votes(store)]
    return {"ok": True, "recent": recent, "labels": labels, "sessions": sessions(store)}


def find_events(store, params):
    session = str(params.get("session") or "")
    term = str(params.get("term") or "").strip()[:120]
    items = [dict(r) for r in store.conn.execute("""
        SELECT id, substr(coalesce(nullif(summary,''),raw),1,180) AS summary
        FROM events WHERE session=? AND archived=0 AND superseded_by IS NULL
        AND kind NOT IN ('idle','giveup','regret','raw')
        AND (instr(lower(summary||' '||keywords||' '||raw),lower(?))>0 OR cast(id as text)=?)
        ORDER BY id DESC LIMIT 40""", (session, term, term))]
    return {"ok": True, "items": items}
