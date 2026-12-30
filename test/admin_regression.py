"""Exercise the installed hippo-proxy storage and configuration contracts offline."""

import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

import yaml
from hippo.config import Config
from hippo.core.store import Store


sys.path.insert(0, str(Path(__file__).parents[1] / "lib"))
import xujie_feedback as feedback

spec = importlib.util.spec_from_file_location("admin", Path(__file__).parents[1] / "lib/admin-helper.py")
admin = importlib.util.module_from_spec(spec)
spec.loader.exec_module(admin)


class AdminRegression(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / "mem.db"
        self.cfg = self.db.parent / "config.yaml"
        self.store = Store.open(self.db, Config(db_path=str(self.db)))
        self.addCleanup(self.store.close)

    def act(self, action, **params):
        return admin.ACTIONS[action](self.db, self.cfg, params)

    def test_edit_reindexes_keywords_and_retains_values(self):
        event = self.store.add_event(session="s", raw="Alpha coffee", keywords="Alpha",
                                     values=["2030-09-12"], summary="Coffee")
        def tokens():
            return {r[0] for r in self.store.conn.execute(
                "SELECT token FROM kw_index WHERE event_id=?", (event,))}
        self.assertIn("alpha", tokens())
        values = tokens() - {"alpha"}
        self.assertTrue(values)
        self.act("update_event", id=event, keywords="Beta 燕麦拿铁")
        self.assertEqual(tokens(), values | {"beta", "燕麦拿铁"})
        self.act("update_event", id=event, summary="Hello")
        self.assertEqual(tokens(), values | {"beta", "燕麦拿铁"})
        self.act("delete_event", id=event)
        self.assertFalse(self.act("pin", id=event)["ok"])
        self.assertFalse(self.act("pin", id=99999)["ok"])

    def test_preview_is_read_only(self):
        self.act("remember", session="coffee", text="晚饭后爱喝燕麦拿铁", keywords="燕麦拿铁 咖啡")
        def snapshot():
            return list(self.store.conn.iterdump())
        before = snapshot()
        preview = self.act("recall_test", query="燕麦拿铁 咖啡")
        self.assertEqual(preview["session"], "coffee")
        self.assertTrue(preview["items"])
        self.assertIn("燕麦拿铁", preview["packedText"])
        self.assertEqual(snapshot(), before)

    def test_session_bound_doubt_and_plan(self):
        doubt = self.store.add_doubt(session="s2", question="喝什么？")
        reply = self.act("resolve_doubt", id=doubt, answer="燕麦拿铁", session="wrong")
        self.assertEqual(self.store.get_event(reply["eventId"]).session, "s2")
        self.assertFalse(self.act("resolve_doubt", id=doubt, answer="again")["ok"])
        self.store.add_curiosity(session="s2", question="热的？", gap_kind="doubt", gap_ref="1",
                                 impact=.5, urgency=.5, novelty=.5, priority=.5)
        self.act("add_plan", session="other", content="unrelated")
        plan = self.act("add_plan", session="s2", content="带咖啡杯")
        state = self.act("vitals", session="s2")
        self.assertEqual([p["id"] for p in state["plans"]], [plan["id"]])
        self.assertEqual(state["curiosity"][0]["question"], "热的？")
        self.assertTrue(self.act("dismiss_plan", id=plan["id"])["ok"])
        self.assertFalse(self.act("dismiss_plan", id=plan["id"])["ok"])
        self.assertFalse(self.store.recent_fired_plans("s2"))

    def test_alias_and_invalid_yaml(self):
        key = "sk-" + "example-" + "0" * 10
        self.cfg.write_text(f"upstream:\n  api_key: {key}\n  model: custom\n", encoding="utf8")
        state = self.act("config_get")
        self.assertNotIn(key, json.dumps(state))
        self.assertEqual(state["config"]["deepseek"]["model"], "custom")
        self.act("config_save", config={"pack": {"memory_tokens": 400}})
        saved = yaml.safe_load(self.cfg.read_text(encoding="utf8"))
        self.assertEqual(saved["deepseek"]["api_key"], key)
        self.assertNotIn("upstream", saved)
        self.act("config_save", config={}, clearApiKey=True)
        self.assertNotIn(key, self.cfg.read_text(encoding="utf8"))
        self.cfg.write_text("deepseek: [", encoding="utf8")
        with self.assertRaisesRegex(ValueError, "已保留原文件"):
            self.act("config_save", config={})
        self.assertEqual(self.cfg.read_text(encoding="utf8"), "deepseek: [")


if __name__ == "__main__":
    unittest.main()
