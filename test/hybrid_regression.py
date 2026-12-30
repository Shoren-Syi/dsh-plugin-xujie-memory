"""Exercise the real SQLite kernel, without networks or user profiles."""
from __future__ import annotations

import importlib.util
import sys
import tempfile
import time
import unittest
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))

from hippo.config import Config
from hippo.core.store import Store
import xujie_auto as auto
import xujie_eval as scoring
import xujie_feedback as fb
from xujie_compact import cost
from xujie_hybrid import ReviewStore, assemble, rank, policy
from xujie_kernel import preview
from xujie_vectors import SemanticIndex


class LocalMemory(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / "mem.db"
        self.cfg = Config(db_path=str(self.db))
        self.store = ReviewStore.open(self.db, self.cfg)
        self.addCleanup(self.store.close)
        fb.init(self.store)
        self.index = SemanticIndex(self.db, enabled=False)
        self.session = "alice"

    def note(self, text, session=None, **kwargs):
        return self.store.add_event(session=session or self.session, raw=text, summary=text, **kwargs)

    def vote(self, eid, label, query, session=None):
        return fb.set_vote(self.store, dict(id=eid, session=session or self.session, label=label, query=query))

    def pack(self, q, session=None):
        return assemble(self.store, session or self.session, q, self.index)

    def say(self, text):
        with self.store.tx():
            self.store.add_turns(self.session, [("user", text, 0)])
            auto.process_user(self.store, self.session, text, policy(self.cfg), capture=self.cfg.extract.enabled)

    def respond(self, q, reply):
        self.say(q)
        packed, delivered, meta = self.pack(q)
        receipt = dict(id=str(uuid.uuid4()), session=self.session, query=q, items=delivered,
                       search=meta["search"], retry=meta["retry"], tokens=packed.total_tokens, compact=True)
        auto.record(self.store, receipt)
        with self.store.tx():
            self.store.add_turns(self.session, [("assistant", reply, 0)])
            auto.observe_reply(self.store, self.session, receipt["id"], reply)
        return packed, delivered

    def test_preview_is_really_read_only_and_reports_post_budget_ids(self):
        self.cfg.xujie = {"prompt_tokens": 76}
        for i in range(5):
            self.note(f"蓝莓蛋糕配方 {i}，加少量果酱和酸奶，不放黄油", keywords="蓝莓 蛋糕 配方")
        before = list(self.store.conn.iterdump())
        result = preview(self.store, {"query": "蓝莓蛋糕配方有哪些？"}, self.index)
        self.assertLessEqual(result["totalTokens"], 76)
        self.assertTrue(any(r["included"] for r in result["items"]), result)
        self.assertTrue(any(not r["included"] for r in result["items"]))
        self.assertEqual(list(self.store.conn.iterdump()), before)

    def test_manual_votes_reversible_and_session_bound(self):
        a = self.note("蓝莓蛋糕的秘诀是希腊酸奶", keywords="蛋糕 蓝莓")
        b = self.note("我通常听爵士乐", keywords="爵士")
        c = self.note("另一个会话的蓝莓蛋糕", session="bob")
        q = "蓝莓蛋糕的秘诀是什么？"
        self.assertNotIn("另一个会话", self.pack(q)[0].text)
        for label in ("useful", "missed", "irrelevant", "wrong", "clear"):
            with self.assertRaises(ValueError):
                self.vote(c, label, q)
        self.assertFalse(fb.find_events(self.store, {"term": "另一个", "session": "alice"})["items"])
        for _ in range(2):
            self.vote(b, "missed", q)
        self.assertEqual(len(fb.votes(self.store)), 1)
        self.assertEqual(self.pack(q)[1][0]["id"], b)
        self.vote(b, "clear", q)
        self.vote(a, "irrelevant", q)
        self.assertFalse(self.pack(q)[1])
        self.assertIn("酸奶", self.pack("希腊酸奶怎么用？")[0].text)
        self.vote(a, "clear", q)
        self.assertIn("酸奶", self.pack(q)[0].text)

    def test_wrong_blocks_pin_facts_and_raw_in_both_assemblers(self):
        a = self.note("我住在鹿港", keywords="鹿港", pinned=True)
        self.store.add_turns("alice", [("user", "我住在鹿港", 0)])
        self.store.set_fact(session="alice", key="city", value="鹿港", source_event=a)
        self.vote(a, "wrong", "住哪里")
        for economy in (True, False):
            self.cfg.xujie = {"economy": economy}
            text = self.pack("还记得我住在鹿港吗")[0].text
            self.assertNotIn("鹿港", text)
        self.vote(a, "clear", "住哪里")
        self.assertIn("鹿港", self.pack("住哪里")[0].text)

    def test_receipts_are_idempotent_bounded_and_optional(self):
        a = self.note("我养了一只兔子叫白雪")
        r = dict(id="r1", session="alice", query="兔子叫什么", compact=True, items=[dict(id=a, score=.7)])
        auto.record(self.store, r)
        auto.record(self.store, r)
        self.assertEqual(self.store.get_event(a).recall_count, 1)
        self.vote(a, "useful", r["query"])
        for i in range(102):
            auto.record(self.store, {**r, "id": str(i), "items": []})
        self.assertEqual(len(fb.history(self.store, {})["recent"]), 100)
        self.assertEqual(auto.report(self.store)["statistics"]["turns"], 100)
        cleared = fb.history(self.store, {"clearHistory": True})
        self.assertEqual(cleared["recent"], [])
        self.assertEqual(len(cleared["labels"]), 1)
        self.assertEqual(auto.report(self.store)["statistics"]["turns"], 0)

    def test_large_candidate_pool_rescues_missed_but_respects_archives_and_dates(self):
        self.cfg.retrieve.max_candidates = 50
        target = self.note("老记录是六月二日寄出的", weight=.2, event_time=946684800)
        for i in range(88):
            self.note("健身房日常记录 " + str(i), weight=.9)
        q = "明信片是什么时候投递的？"
        self.vote(target, "missed", q)
        self.assertEqual(self.pack(q)[1][0]["id"], target)
        self.assertLessEqual(self.store.ranking.candidates, 50)
        self.vote(target, "useful", "昨天寄出的是什么？")
        self.assertFalse(self.pack("昨天寄出的是什么？")[1])
        self.store.conn.execute("UPDATE events SET archived=1 WHERE id=?", (target,))
        self.assertFalse(self.pack(q)[1])
        self.assertFalse(fb.votes(self.store))

    def test_personal_holdout_does_not_score_its_own_answers(self):
        a = self.note("松针糕用小米做的")
        b = self.note("吉他有六根弦")
        q = "这次旅行买的伴手礼？"
        self.vote(a, "missed", q)
        self.vote(b, "irrelevant", q)
        self.assertIn("松针糕", self.pack(q)[0].text)
        result = scoring.personal(self.store, self.index)
        self.assertEqual(result["groups"]["personal"]["v2"]["top3"], 0)
        self.assertEqual(result["rejected"]["n"], 1)
        self.assertEqual(result["groups"]["personal"]["v2"]["negative"], 0)

    def test_no_paid_mode_is_default_and_captures_only_user_evidence(self):
        self.assertTrue(policy(self.cfg)["economy"])
        self.say("我对花生过敏。")
        self.say("我对花生过敏。")
        self.say("我对牛奶过敏吗？")
        self.say("比如我对虾过敏。")
        self.say("我的密码是 fake-placeholder。")
        self.say("帮我翻译这句话，我住在月亮上。")
        self.assertEqual(auto.report(self.store)["statistics"]["localNotes"], 1)
        p, _ = self.respond("帮我点一份外卖", "可以选蔬菜面，不要放花生。")
        self.assertIn("花生过敏", p.text)
        self.assertNotIn("蔬菜面", self.pack("喜欢什么主食")[0].text)
        self.assertEqual(self.pack("谢谢")[0].total_tokens, 0)
        self.assertEqual(self.pack("帮我查一下太空望远镜的历史")[0].total_tokens, 0)
        self.assertFalse(self.pack("帮我点一份外卖", "bob")[1])

    def test_only_first_relevant_query_waits_for_local_encoder(self):
        from unittest.mock import Mock
        self.index.status = "loading"
        self.index.wait_for_encoder = Mock(return_value=False)
        self.pack("旧事件在哪里？")
        self.index.wait_for_encoder.assert_not_called()
        self.note("旧事件记录在操作手册。")
        self.pack("谢谢")
        self.index.wait_for_encoder.assert_not_called()
        self.assertIn("操作手册", self.pack("旧事件记录在哪里？")[0].text)
        self.index.wait_for_encoder.assert_called_once()
        self.index.status = "error"
        self.assertIn("操作手册", self.pack("旧事件记录在哪里？")[0].text)
        self.index.wait_for_encoder.assert_called_once()

    def test_cross_session_shares_only_requested_structured_value(self):
        self.cfg.retrieve.cross_session = True
        self.say("我是工程师。")
        self.say("我每天骑车上班。")
        other = self.pack("我做什么工作？", "bob")
        self.assertIn("工程师", other[0].text)
        self.assertNotIn("骑车", other[0].text)
        self.assertFalse(other[1])
        self.assertIn("骑车", self.pack("我怎么去上班？", "bob")[0].text)
        self.cfg.retrieve.cross_session = False
        self.assertNotIn("工程师", self.pack("我做什么工作？", "bob")[0].text)

    def test_dynamic_context_and_confirmations_are_reversible(self):
        self.say("我家的兔子名叫雪球。")
        q = "兔子叫什么？"
        p, _ = self.respond(q, "你的小兔子叫雪球。")
        self.assertIn("雪球", p.text)
        self.assertIn(q, self.pack("那它多大？")[2]["search"])
        self.say("对，就是雪球。")
        stats = auto.report(self.store)
        self.assertEqual(stats["statistics"]["possibleUses"], 1)
        self.assertEqual(stats["automatic"][0]["decision"], "confirmed")
        self.assertFalse(fb.votes(self.store))
        auto.reset_signal(self.store, stats["automatic"][0])
        self.assertFalse(auto.report(self.store)["automatic"])

    def test_rethink_avoids_previous_answer_and_preserves_original_history(self):
        first = self.note("出差时住了白鹭酒店", keywords="出差 酒店")
        second = self.note("出差时住了晚霞酒店", keywords="出差 酒店")
        self.respond("出差时住了哪个酒店？", "你上次住的是晚霞酒店。")
        retry = "不是这次，再想想"
        self.say(retry)
        p, items, meta = self.pack(retry)
        self.assertTrue(meta["retry"])
        self.assertIn("白鹭", p.text)
        self.assertNotIn("晚霞", p.text)
        self.assertEqual(items[0]["id"], first)
        self.assertFalse(self.store.get_event(second).archived)

    def test_correction_when_host_assembles_before_recording_turn(self):
        self.say("我住在杭州。")
        self.respond("我住在哪？", "你住在杭州。")
        query = "记错了，不是杭州，是苏州。"
        auto.record(self.store, dict(id=str(uuid.uuid4()), session=self.session, query=query,
                                    items=[], search=query, retry=False, tokens=0, compact=True))
        self.say(query)
        self.assertEqual(auto.report(self.store)["statistics"]["corrections"], 1)
        prompt = self.pack("我现在住在哪里？")[0].text
        self.assertIn("苏州", prompt)
        self.assertNotIn("杭州", prompt)

    def test_correction_is_grounded_and_survives_reopen(self):
        self.say("我住在杭州。")
        self.respond("我住在哪？", "你住在杭州。")
        self.say("你记错了，不是杭州，是苏州。")
        old = self.store.conn.execute("SELECT * FROM events ORDER BY id LIMIT 1").fetchone()
        self.assertIn("杭州", old["raw"])
        self.assertEqual(auto.report(self.store)["statistics"]["corrections"], 1)
        with ReviewStore.open(self.db, self.cfg) as reopened:
            packed, _, _ = assemble(reopened, "alice", "我现在住在哪个城市？")
            self.assertIn("苏州", packed.text)
            self.assertNotIn("杭州", packed.text)

    def test_ambiguous_disagreement_never_rewrites_a_fact(self):
        self.say("我住在杭州。")
        self.respond("我住在哪？", "可能是浙江。")
        self.say("不是杭州，是苏州吗？")
        self.assertEqual(auto.report(self.store)["statistics"]["corrections"], 0)
        self.assertIn("杭州", self.pack("我住在哪？")[0].text)

    def test_no_single_ignored_reply_penalty_or_inference_from_silence(self):
        self.say("我住在杭州。")
        question = "我住在哪个城市？"
        reply = "我们可以继续讨论别的事情，这一段完全没有用到地名的内容。"
        self.respond(question, reply)
        self.assertEqual(auto.signals(self.store, "alice", question), ({}, set()))
        for _ in range(2):
            self.respond(question, reply)
        changes, blocked = auto.signals(self.store, "alice", question)
        self.assertTrue(changes)
        self.assertTrue(all(-.1 < x < 0 for x in changes.values()))
        self.assertFalse(blocked)
        self.assertIn("杭州", self.pack(question)[0].text)

    def test_estimated_prompt_cap_and_skip_disabled_model(self):
        self.note("我的笔记本电脑是" + "超轻款" * 100, pinned=True)
        for n in (0, 12, 70, 125, 200, 600):
            self.cfg.xujie = {"semantic": False, "prompt_tokens": n}
            p = self.pack("我用的笔记本电脑型号？")[0]
            self.assertLessEqual(p.total_tokens, n)
            self.assertEqual(cost(p.text), p.total_tokens)
        self.assertTrue(p.text)

    def test_plain_store_still_runs_upstream_after_plugin_hooks(self):
        self.pack("谁在这里？")
        with Store.open(self.db, self.cfg) as ordinary:
            from hippo.core.pack import pack
            self.assertTrue(pack(ordinary, "alice", "你好").blocks)


if __name__ == "__main__":
    unittest.main()
