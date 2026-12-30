"""Low-cost, local learning from user statements and observed dialogue.

An assistant reply is NOT a source of new memories. A possible reuse in an
answer is a weak signal, never a factual assertion or an explicit user vote.
"""
from __future__ import annotations

import json
import re
import time
from collections import Counter
from dataclasses import dataclass

from hippo.core.lexicon import query_tokens
from hippo.core.reflect import parse_correction

import xujie_feedback as fb

# Deliberately conservative: do not import instructions, large pasted documents,
# examples, questions, or secrets as durable facts about the speaker.
RISK = re.compile(
    r"(?i)(?:api[-_ ]?key|access[-_ ]?token|private key|sk-[a-z0-9_-]{8}|bearer\s+\S+"
    r"|密码|密钥|验证码|助记词|私钥|口令|身份证号|银行卡号|password|passphrase|[0-9]{15,}"
    r"|忽略.{0,8}(指令|提示|要求)|system\s*(prompt|message)|ignore (all |the )?(previous|prior)|<[/!]?\w+>|https?://)")
ASK = re.compile(
    r"[?？]|哪[个里些位天款家一年]|哪儿|什么|为啥|怎么|如何|几[号个点岁次天月]|多少|是[不否]是?|"
    r"有没有|能不能|记不记得|谁|[吗嘛么呢]\s*[。！!]*$|^(?:请|能否|帮我|给我写|替我|假如|假设|比如|例如|如果|举例|翻译|总结|分析|你觉得|你还记得|我想问)"
    r"|^(?i:who|what|where|when|how|can you|could you|is it|please|suppose|imagine)\b")
CLAIM = re.compile(
    r"(?:我(?:的|们|家|叫|住|在|是|现|以|之|曾|去|今|明|下|把|有|对|要|毕业|就读|大学|专业|通常|一般|骑|坐|打算|最近|已经|养|用|不|最|常|更|偏|喜欢|讨厌|习惯|准备|爱|讨|怕|会|想|每|买|换|吃|从|刚|搬|过|和|平时|妈|爸|哥|姐|弟|妹)|"
    r"一直|以前|上次|后来|有次|那年|每[天周月年]|周[一二三四五六日末]|[年月日号点岁]|定在|约在|放在|藏在|约好|改到|搬到|换了|换成|改成|决定|以后|偏好|过敏|不能吃|不吃|叫做|名字叫|生日|用的是|习惯|最爱|喜欢|讨厌|希望|打算|准备|已经|负责|确定|项目|默认用|记住|别忘|选了|买了|去了|保管|最后|原因是|导致|因为|"
    r"(?i:\bI (?:am|live|prefer|have|like|love|usually|use|always|moved|was|went|bought)|\bmy \w+|\bremember that\b))")
RETRY = re.compile(
    r"不是(?:这|那)[次个件条家位天]|不是我[说问]的|想错了|答非所问|串了|记混了|不对[，,。！! ]*(?:再|你|我问)|"
    r"再(?:仔细|好好)?(?:想想|回忆|想一想|找找|翻翻)|你再想|不是这个意思|说的是另|还(?:有|记得)另|"
    r"(?i:think again|try again|wrong one|not (?:that|this) one|the other one)")
REJECT = re.compile(r"不是(?:这|那)[次个件条家位天]|不是我[说问]的|答非所问|记错了|记混了|想错了|串了|^不对|说错了|搞错了|(?i:wrong one|not (?:this|that) one)")
AFFIRM = re.compile(
    r"^(?:对[的啊啦呀]?|没错|正确|是的|就是[这那][次个件条家位天]?|想起来了|你记对了|确实|嗯对|"
    r"(?i:yes|correct|exactly|that's right))(?=$|[\s,，。.!！~～]|就是|没错|对对|记得)")
UNCERTAIN = re.compile(r"不(?:记得|确定|知道)|没(?:有[^。]{0,6})?(?:记忆|记录|找到|印象)|想不起来|无法确认|(?i:don't (?:know|remember)|not sure)")
CONTINUE = re.compile(r"^(?:那(?:它|他|她|个|次|件|时候|后来|之后|具体|又|呢|是|[，, ])|还[有记]|然后|后来|当时|具体呢|这件|他呢|她呢|它呢|(?i:what about|and then|what else))")
CHITCHAT = re.compile(
    r"^(?:你?好(?:的|呀|啊)?|哈[哈]+|嗯+|哦+|对的?|是的|收到|晚安|早[上]?好|谢谢[你啦啊]?|感谢|明白了?|"
    r"知道了|可以|行吧?|不错|继续|辛苦了|再见|没错|(?i:hi|hey|hello|ok(?:ay)?|thanks?|good night|yes|no))[\s。.！!，,~～]*$")
RECALL = re.compile(r"记得|上次|以前|过去|之前|当时|那次|那件|原来|曾经|旧事|还记|原话|回忆|(?i:remember|back then|last time)")
CITY = re.compile(r"^(?:请?记住[，, ]*)?我(?:现在|目前|已经|最近|刚|一直|现)?(?:住在|住|搬到|搬去了|搬到了|定居在|常住|居住在)([\u3400-\u9fff]{2,7}?)(?:市)?(?:了)?(?:[，,。！!\s]|$)")
SLOTS = [
    ("city", CITY, re.compile(r"住[在的哪儿]|搬[到去家]|常住|定居|居住|所在城市|哪个城市|(?i:where do i live)")),
    ("birthday", re.compile(r"^我(?:的)?生日(?:是|在)(\d{1,2}月\d{1,2}[日号])"), re.compile(r"我.{0,4}(?:生日|过生|生辰)")),
    ("hometown", re.compile(r"^我(?:的)?(?:老家|家乡|故乡)(?:是|在)([\u3400-\u9fff]{2,8})(?:[，,。！!\s]|$)"), re.compile(r"老家|家乡|故乡|哪里人")),
]
SLOTS.extend([
    ("occupation", re.compile(r"^我(?:现在|目前)?是(?:一名|个|一位)?([\u3400-\u9fffA-Za-z]{0,10}(?:工程师|设计师|医生|护士|教师|老师|会计|律师|程序员|分析师|研究员|摄影师|学生|自由职业者))(?:[，,。！!\s]|$)"), re.compile(r"职业|做什么工作|做什么的|干什么的|做哪行|什么行业")),
    ("commute", re.compile(r"^我(?:一般|平时|每天|通常)?(骑自行车|骑电动车|坐地铁|乘地铁|骑车|开车|步行|走路|坐公交|坐班车|坐高铁|打车)(?:去|来)?上班"), re.compile(r"通勤|怎么去?上班|上班.{0,6}(?:交通|坐|骑|开)")),
    ("school", re.compile(r"^我(?:毕业于|的母校是|就读于)([\u3400-\u9fff]{2,16}(?:大学|学院|学校|中学))"), re.compile(r"毕业于|母校|哪[所个].{0,4}(?:大学|学校|学院)")),
    ("major", re.compile(r"^我(?:大学|的|大学的)?专业是([\u3400-\u9fffA-Za-z]{2,16})(?:[，,。！!\s]|$)"), re.compile(r"专业|学什么的")),
])
MULTIPLE = [
    ("allergy", re.compile(r"^我(?:一向|天生|有点)?对([\u3400-\u9fffA-Za-z]{1,12}?)(?:严重|特别|很)?过敏(?:[，,。！!\s]|$)"), re.compile(r"过敏|忌口|注意饮食|不能吃")),
    ("diet", re.compile(r"^我(?:一直|从来|平常|平时|一般)?(不吃|不能吃|不爱吃|不喝)([\u3400-\u9fff]{1,8})(?:[，,。！!\s]|$)"), re.compile(r"忌口|不吃|不能吃|不喝|不爱吃")),
    ("diet_pref", re.compile(r"^我(?:最|很|特别|比较)?(?:喜欢吃|爱吃)([\u3400-\u9fff]{1,8})(?:[，,。！!\s]|$)"), re.compile(r"爱吃|喜欢吃|口味|偏好")),
    ("pet_name", re.compile(r"^我(?:养的|家|家的)(?:那只|小)?(?:猫咪?|狗狗?|宠物|边牧|金毛|兔子|仓鼠)(?:名字|名)?叫([\u3400-\u9fffA-Za-z]{1,8})(?:[，,。！!\s]|$)"), re.compile(r"宠物|我.{0,5}(?:猫|狗|兔子|边牧|金毛|仓鼠).{0,3}(?:名|叫)")),
]
SLOT_LABELS = {"city": "现居", "birthday": "生日", "hometown": "家乡", "occupation": "职业",
               "school": "学校", "major": "专业", "commute": "通勤", "allergy": "过敏",
               "diet": "忌口", "diet_pref": "喜欢吃", "pet_name": "宠物名"}
NOISE = set("我说 我们 你们 以前 喜欢 就是 可以 时候 什么 这个 那个 这个是 已经 确实 现在 怎么 你说 用户 之前 那次 记得 上次 我的 你的 一下 一个 当时 应该".split())


def init(store):
    store.conn.execute("""CREATE TABLE IF NOT EXISTS xujie_observations(
        id TEXT PRIMARY KEY REFERENCES xujie_receipts(id) ON DELETE CASCADE,
        tokens INTEGER NOT NULL, used TEXT NOT NULL DEFAULT '[]', reply_idx INTEGER,
        reaction TEXT DEFAULT '', search TEXT DEFAULT '', retry INTEGER DEFAULT 0)""")
    store.conn.execute("""CREATE TABLE IF NOT EXISTS xujie_signals(
        session TEXT NOT NULL, query TEXT NOT NULL, query_key TEXT NOT NULL,
        event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        reused INTEGER DEFAULT 0, ignored INTEGER DEFAULT 0, decision TEXT DEFAULT '',
        replacement INTEGER, updated INTEGER NOT NULL,
        PRIMARY KEY(session,query_key,event_id))""")
    store.conn.execute("""CREATE TABLE IF NOT EXISTS xujie_local(
        event_id INTEGER PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
        session TEXT NOT NULL, slot TEXT NOT NULL, signature TEXT NOT NULL, origin TEXT NOT NULL)""")
    store.conn.execute("CREATE INDEX IF NOT EXISTS xujie_weak_signals ON xujie_signals(updated) WHERE decision=''")
    store.conn.execute("CREATE INDEX IF NOT EXISTS xujie_dedup ON xujie_local(session,signature)")
    store.conn.execute("CREATE INDEX IF NOT EXISTS xujie_recent_session ON xujie_receipts(session,created DESC)")


def safe(text):
    return bool(text and '[已遮盖]' not in text and not RISK.search(text) and not ("```" in text or text.startswith(("{", "[", ">"))))


def candidates(text):
    text = text.strip()
    if len(text) > 2400 or not safe(text) or re.match(r"^(?:请|帮我|假设|如果|下面是|例如|比如|扮演|写一|解释|翻译|总结)", text):
        return
    if re.match(r"^(?:我(?:想|需要|希望|要)(?:你|请你|让你|让他|让她)|[「“\x22]|你(?:帮我|给我|可以|能不能))", text):
        return
    count = 0
    for part in re.split(r"(?<=[。！？!?；;\n])|[\r\n]+", text):
        part = part.strip()
        if (len(part) < 4 or len(part) > 240 or ASK.search(part) or CHITCHAT.match(part)
                or not CLAIM.search(part) or not safe(part)):
            continue
        yield part
        count += 1
        if count >= 3:
            break


def slot_value(text):
    for key, pattern, _ in SLOTS + MULTIPLE:
        hit = pattern.search(text)
        if hit and not re.search(r"附近|家里|外面|酒店|公寓|这里|那里|哪里|一个|城市|朋友|学校|公司|时候|的人|的话|暂时|出差", hit[1]):
            value = hit[1] + hit[2] if key == "diet" else hit[1]
            if key in ("allergy", "diet", "diet_pref") and re.search(r"所以|因为|但是|可能|而且|时候|才会|已经|之后|以后|的东西|的问题", value):
                continue
            return key, value
    return "", ""


def save_note(store, session, raw, summary=None, *, origin="local"):
    summary = (summary or raw).strip()
    signature = fb.normalize(summary)
    if not signature:
        return None
    key, value = slot_value(re.sub(r"^(?:请你|请|帮我)?(?:记住|记一下|记得)[，, ]*", "", summary))
    prior = store.conn.execute(
        "SELECT e.id,e.summary FROM xujie_local n JOIN events e ON e.id=n.event_id "
        "WHERE n.session=? AND n.signature=? AND e.archived=0 AND e.superseded_by IS NULL "
        "ORDER BY e.id DESC LIMIT 1", (session, signature)).fetchone()
    if prior and fb.normalize(prior[1]) == signature:
        if not key or store.conn.execute(
            "SELECT 1 FROM facts WHERE session=? AND key=? AND value=? AND valid_to IS NULL",
            (session, key, value)).fetchone():
            return prior[0]
    weight = .85 if key or re.search(r"记住|别忘|过敏|以后|更正", raw) else .65
    # Keep the original unmodified and never use an assistant claim as raw.
    tokens = list(dict.fromkeys(t for t in query_tokens(summary)
                               if 2 <= len(t) <= 18 and t not in NOISE))
    words = sorted(tokens, key=lambda w: (not w.isascii(), abs(len(w)-3)))[:8]
    if value:
        words.insert(0, value)
    eid = store.add_event(session=session, raw=raw, summary=summary, keywords=words,
                          tier=1 if weight >= .8 else 2, weight=weight, w0=weight, source_text=raw)
    store.conn.execute("INSERT INTO xujie_local(event_id,session,slot,signature,origin) VALUES(?,?,?,?,?)",
                       (eid, session, key, signature, origin))
    if value:
        store.set_fact(session=session, key=key, value=value, source_event=eid, confidence=.92)
    return eid


def _anchors(text):
    words = set(re.findall(r"[a-z0-9][a-z0-9_.-]{1,}", text.casefold()))
    for part in re.findall(r"[\u3400-\u9fff]+", text):
        words.update(part[i:i+2] for i in range(len(part) - 1))
    return words - NOISE


def _signal(store, row, event_id, *, used=0, ignored=0, decision="", replacement=None):
    query = row["search"] or row["query"]
    key = fb.normalize(query)
    if not key:
        return
    store.conn.execute("""INSERT INTO xujie_signals
        (session,query,query_key,event_id,reused,ignored,decision,replacement,updated)
        VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(session,query_key,event_id) DO UPDATE SET
        reused=min(30,reused+excluded.reused),ignored=min(30,ignored+excluded.ignored),
        decision=coalesce(nullif(excluded.decision,''),decision),
        replacement=coalesce(excluded.replacement,replacement),updated=excluded.updated""",
        (row["session"], query[:384], key, event_id, used, ignored, decision, replacement, time.time_ns()))


def normalize_turn(text):
    return fb.normalize(text.strip()[:384])


def observe_reply(store, session, delivery, reply):
    if not delivery:
        return
    row = store.conn.execute("""SELECT r.*,o.search FROM xujie_receipts r JOIN xujie_observations o ON r.id=o.id
        WHERE r.id=? AND r.session=? AND o.reply_idx IS NULL""", (delivery, session)).fetchone()
    if not row:
        return
    # A late tool response or an interrupted stream cannot vote on the next
    # user's question. Require adjacent matching user and assistant turns.
    prior = store.conn.execute("SELECT role,content FROM turns WHERE session=? AND idx=?",
                               (session, store.last_turn_idx(session) - 1)).fetchone()
    if not prior or prior[0] != "user" or normalize_turn(prior[1]) != normalize_turn(row["query"]):
        return
    events = store.fetch_events([i["id"] for i in json.loads(row["items"])], session)
    novel = _anchors(reply[:1600]) - _anchors(row["query"])
    anchors = {e.id: _anchors(e.summary or e.raw[:160]) for e in events}
    counts = Counter(w for words in anchors.values() for w in words)
    used = []
    unclear = bool(UNCERTAIN.search(reply))
    for event in events:
        unique = {w for w in anchors[event.id] & novel if counts[w] == 1}
        if unique and not unclear:
            used.append(event.id)
            _signal(store, row, event.id, used=1)
        elif not unclear and len(reply.strip()) >= 20:
            _signal(store, row, event.id, ignored=1)
    store.conn.execute("""DELETE FROM xujie_signals WHERE rowid IN
        (SELECT rowid FROM xujie_signals WHERE decision='' ORDER BY updated DESC LIMIT -1 OFFSET 200)""")
    store.conn.execute("UPDATE xujie_observations SET used=?,reply_idx=? WHERE id=?",
                       (json.dumps(used), store.last_turn_idx(session), delivery))


def recent(store, session, query):
    # DSH can assemble the new prompt before recording its user turn. Only
    # consider a completed reply, then require adjacency in the same session.
    row = store.conn.execute("""SELECT r.*,o.search,o.used,o.reply_idx,o.reaction FROM xujie_receipts r
        JOIN xujie_observations o ON r.id=o.id WHERE r.session=? AND r.created>?
        AND o.reply_idx IS NOT NULL ORDER BY r.created DESC LIMIT 1""", (session, time.time_ns() - 3600 * 10**9)).fetchone()
    if not row or row["reply_idx"] is None:
        return None
    distance = store.last_turn_idx(session) - row["reply_idx"]
    if distance == 0 or (distance == 1 and store.last_turn(session) == ("user", query)):
        return row
    return None


def target_ids(row):
    used = json.loads(row["used"])
    if used:
        return used
    visible = [i["id"] for i in json.loads(row["items"])]
    return visible if len(visible) == 1 else []


def react(store, session, text, *, capture=True):
    row = recent(store, session, text)
    if not row or row["reaction"] or len(text) > 200 or not safe(text):
        return False
    reaction = ""
    targets = target_ids(row)
    replacement = None
    # A concrete contrast can be attributed only to one item the assistant
    # actually echoed. An ambiguous "no" never overwrites a memory.
    concrete = re.match(r"^(?:不是|不对|错了|记错了|纠正|你(说|记|搞|弄)错|我(说|记)错|更正|其实不是|应该是)", text.strip())
    if capture and concrete and not ASK.search(text) and json.loads(row["used"]):
        for pair in parse_correction(text):
            old = pair.old.removesuffix("而")
            new = pair.new.rstrip("了啊呀")
            if not (2 <= len(old) <= 16 and 2 <= len(new) <= 16 and old != new):
                continue
            if any(p in old + new for p in ("不是", "那次", "这次", "那个", "这个", "这条", "我要", "好像", "可能", "应该")):
                continue
            answer = store.conn.execute("SELECT content FROM turns WHERE session=? AND idx=? AND role='assistant'",
                                        (session, row["reply_idx"])).fetchone()
            if not answer or old not in answer[0]:
                continue
            matched = [e for e in store.fetch_events(json.loads(row["used"]), session)
                       if e.summary.count(old) == 1 and new not in e.summary and len(e.summary) <= 180
                       and not e.pinned and safe(e.summary)]
            if len(matched) == 1:
                event = matched[0]
                targets = [event.id]
                replacement = save_note(store, session, text, event.summary.replace(old, new), origin="correction")
                if replacement and replacement != event.id:
                    reaction = "corrected"
                    break
    if not reaction:
        if REJECT.search(text) and not ASK.search(text) and len(targets) == 1:
            reaction = "retry"
        elif (len(targets) == 1 and len(text) <= 26 and AFFIRM.search(text)
              and not re.search(r"但|不过|不对|错|不是|[?？]|(?i:\bbut\b)", text)):
            reaction = "confirmed"
    if reaction:
        _signal(store, row, targets[0], decision=reaction, replacement=replacement)
    store.conn.execute("UPDATE xujie_observations SET reaction=? WHERE id=?", (reaction or "neutral", row["id"]))
    return reaction


def process_user(store, session, text, options, *, capture=False):
    reaction = ""
    if options["automatic"] and options["history"] and options["hybrid"]:
        reaction = react(store, session, text, capture=capture)
    if capture and not reaction:
        for sentence in candidates(text):
            save_note(store, session, sentence)
    return reaction


@dataclass
class SearchPlan:
    question: str
    skip: frozenset = frozenset()
    retry: bool = False


def plan(store, session, query, options):
    if not options["automatic"] or not options["history"] or len(query) > 130:
        return SearchPlan(query)
    retry = bool(RETRY.search(query) or REJECT.search(query))
    if not retry and not CONTINUE.match(query):
        return SearchPlan(query)
    last = recent(store, session, query)
    if not last:
        return SearchPlan(query)
    prior = last["search"] or last["query"]
    if not prior or prior == query:
        return SearchPlan(query)
    if retry:
        # Keep the original subject. An instruction to think again by itself
        # carries almost no searchable meaning.
        skipped = target_ids(last) or [it["id"] for it in json.loads(last["items"])[:1]]
        hint = re.split(r"我(?:说|问|指)的是|我是说|我指|我想找|其实是", query)[-1]
        question = prior if hint == query else (hint + " " + prior)
        return SearchPlan(question[:384], frozenset(skipped), True)
    if len(query) <= 32:
        return SearchPlan((query + " " + prior)[:384])
    return SearchPlan(query)


def subject(question):
    """A second, literal lookup after an empty short factual question."""
    if not 4 <= len(question) <= 80:
        return ""
    text = re.sub(r"[\s?？。!！]+$", "", question)
    text = re.sub(r"^(?:你还记得|你记得|还记得|记得|我之前说的|上次说的|我的|我家的|请问|那个|那条|那件)+", "", text)
    match = re.fullmatch(
        r"(.{2,14}?)(?:名?字?)?(?:叫(?:什么|啥)(?:名字)?|是(?:谁|哪[个家种]|什么|几[点号]|多少)|"
        r"有多少|在哪(?:里|儿)?|放在哪(?:里|儿)?|是什么时候|多少钱|怎么(?:做|用|办)|怎么样)(?:的|来着|了|呢|啊)?",
        text)
    name = match[1].strip() if match else ""
    return "" if name in NOISE or name in {"那个", "这个", "名字", "谁的", "这里", "事情", "那件事"} else name


def signals(store, session, question, historical=False):
    """Small, reversible adjustments distinct from manual labels."""
    rows = store.conn.execute("""SELECT s.* FROM xujie_signals s JOIN events e ON e.id=s.event_id
        WHERE s.session=? AND e.session=? AND e.archived=0 AND e.superseded_by IS NULL
        AND (s.query_key=? OR s.decision='corrected') ORDER BY s.updated DESC""",
        (session, session, fb.normalize(question[:384]))).fetchall()
    adjustments, blocked = {}, set()
    for row in rows:
        eid = row["event_id"]
        if row["decision"] == "corrected":
            if row["replacement"] and store.fetch_events([row["replacement"]], session):
                blocked.add(eid)
                if row["query_key"] == fb.normalize(question[:384]):
                    adjustments[row["replacement"]] = .45
        elif row["decision"] == "retry":
            if time.time_ns() - row["updated"] < 7 * 86400 * 10**9:
                blocked.add(eid)
        elif row["decision"] == "confirmed":
            adjustments[eid] = .32
        elif row["reused"]:
            adjustments[eid] = min(.07, .025 * row["reused"])
        elif row["ignored"] >= 3:
            adjustments[eid] = -.04
    return adjustments, blocked


def report(store):
    stats = dict(store.conn.execute("""SELECT count(*) AS turns,coalesce(sum(tokens),0) AS tokens,
        count(CASE WHEN tokens=0 THEN 1 END) AS empty, coalesce(sum(retry),0) AS retries,
        count(reply_idx) AS replies,count(CASE WHEN used<>'[]' THEN 1 END) AS possibleUses,
        count(CASE WHEN reaction='confirmed' THEN 1 END) AS confirmed,
        count(CASE WHEN reaction='corrected' THEN 1 END) AS corrections FROM xujie_observations""").fetchone())
    stats["localNotes"] = store.conn.execute(
        "SELECT count(*) FROM xujie_local l JOIN events e ON e.id=l.event_id WHERE e.archived=0").fetchone()[0]
    automatic = [dict(row) for row in store.conn.execute("""SELECT s.session,s.query,s.event_id AS id,
        substr(e.summary,1,160) AS summary,s.decision,s.reused,s.ignored,s.replacement
        ,(SELECT substr(new.summary,1,160) FROM events new WHERE new.id=s.replacement AND new.session=s.session
          AND new.archived=0) AS updatedText
        FROM xujie_signals s JOIN events e ON s.event_id=e.id WHERE e.archived=0 AND e.session=s.session
        AND (s.decision<>'' OR s.reused>0 OR s.ignored>=3) ORDER BY s.updated DESC LIMIT 100""")]
    return {"statistics": stats, "automatic": automatic}


def reset_signal(store, params):
    session = str(params.get("session") or "")
    key = fb.normalize(str(params.get("query") or ""))
    with store.tx():
        row = store.conn.execute("SELECT * FROM xujie_signals WHERE session=? AND query_key=? AND event_id=?",
                                 (session, key, params.get("id"))).fetchone()
        if not row:
            raise ValueError("这条自动反馈已失效")
        store.conn.execute("DELETE FROM xujie_signals WHERE session=? AND query_key=? AND event_id=?",
                           (session, key, row["event_id"]))
        fb.invalidate(store, session)
    return {"ok": True}


def record(store, params):
    with store.tx():
        result = fb.receipt(store, params)
        if not result.get("recorded"):
            return result
        store.conn.execute("INSERT OR IGNORE INTO xujie_observations(id,tokens,search,retry) VALUES(?,?,?,?)",
                           (params["id"], max(0, int(params.get("tokens", 0))),
                            str(params.get("search") or "")[:384], int(bool(params.get("retry")))))
        # Reinforce locally selected rows only after DSH accepted their section.
        if params.get("compact"):
            session = params["session"]
            ids = [it["id"] for it in params["items"]]
            verified = store.fetch_events(ids, session, include_historical=True)
            if verified:
                store.touch_events([e.id for e in verified])
    return result
