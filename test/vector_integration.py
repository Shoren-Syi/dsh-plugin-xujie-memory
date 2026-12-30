"""Integration test with a real local model. Run after install_semantic.py."""
from __future__ import annotations

import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
from hippo.config import Config
from xujie_hybrid import ReviewStore, assemble, rank
import xujie_feedback as fb
from xujie_vectors import SemanticIndex, model_dir


class LocalSemantic(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / "long.db"
        self.cfg = Config(db_path=str(self.db))
        self.store = ReviewStore.open(self.db, self.cfg)
        self.addCleanup(self.store.close)
        fb.init(self.store)
        self.index = SemanticIndex(self.db)

    def wait(self):
        end = time.monotonic() + 150
        while self.index.building and time.monotonic() < end:
            time.sleep(.04)
        self.assertEqual(self.index.status, "ready", "Set XUJIE_MODEL_DIR to a validated bge directory")
        self.assertTrue(self.index.persistent)
        self.assertFalse(self.index.cache_error)
        self.assertFalse(self.index.building)

    def count(self):
        return self.store.conn.execute("SELECT count(*) FROM xujie_vectors").fetchone()[0]

    def test_restart_large_history_edit_and_delete(self):
        self.cfg.retrieve.max_candidates = 80
        n = int(os.environ.get("XUJIE_STRESS_COUNT", "120"))
        with self.store.tx():
            hit = self.store.add_event(session="s", raw="我家的小狗名叫可乐。", summary="我家的小狗名叫可乐。",
                                       event_time=946684800, weight=.20)
            self.store.add_event(session="other", raw="那只狗狗的名字是白糖。", summary="那只狗狗的名字是白糖。")
            for i in range(n):
                subject = ["开发文档写作进度", "试验项目每周工时", "设备维护与耗材", "汽车保养和加油记录"][i % 4]
                self.store.add_event(session="s", raw=subject + str(i), summary=subject + str(i), weight=.88)
        start = time.perf_counter()
        self.index.warm(self.db)
        self.wait()
        self.assertEqual(self.count(), n+2)
        print("Background index:", self.count(), "events,", round(time.perf_counter()-start, 3), "s")
        # Fresh process state, identical model. No new event embeddings needed.
        self.index = SemanticIndex(self.db)
        self.index.warm(self.db)
        self.wait()
        question = "我养的狗狗叫什么名字？"
        before = list(self.store.conn.execute("SELECT digest FROM xujie_vectors ORDER BY event_id"))
        started = time.perf_counter()
        packed, docs, stats = assemble(self.store, "s", question, self.index)
        print("Warm retrieval:", round((time.perf_counter()-started)*1e3, 2), "ms,", packed.total_tokens, "tokens")
        self.assertEqual(docs[0]["id"], hit, (docs, stats))
        self.assertIn("可乐", packed.text)
        self.assertNotIn("白糖", packed.text)
        self.assertIn("语义", docs[0]["sources"])
        self.assertLessEqual(self.store.ranking.candidates, 80)
        self.assertEqual(before, list(self.store.conn.execute("SELECT digest FROM xujie_vectors ORDER BY event_id")))
        self.store.conn.execute("UPDATE events SET summary='新内容是体操课' WHERE id=?", (hit,))
        self.assertEqual(self.count(), n+1)
        self.index.refresh()
        self.wait()
        self.assertEqual(self.count(), n+2)
        self.assertNotIn("可乐", assemble(self.store, "s", question, self.index)[0].text)
        self.store.conn.execute("UPDATE events SET archived=1 WHERE id=?", (hit,))
        self.assertEqual(self.count(), n+1)
        self.store.delete_event(hit+1)
        self.assertEqual(self.count(), n)

    def test_immediate_recall_on_startup(self):
        self.store.add_event(session="s", raw="门卡交给了前台保管。", summary="门卡交给了前台保管。")
        self.index.warm(self.db)
        packed, _, meta = assemble(self.store, "s", "门卡交给了谁？", self.index)
        self.assertIn("前台", packed.text)
        self.wait()
        self.assertTrue(self.index.wait_for_encoder(0))

    def test_corrupt_model_falls_back_locally(self):
        self.index.folder = self.db.parent
        self.index.load()
        self.assertEqual(self.index.status, "error")
        event = self.store.add_event(session="s", raw="绿茶放在最左边的柜子", summary="绿茶放在最左边的柜子")
        rows, status = rank(self.store, "s", "绿茶放在哪个柜子", self.index)
        self.assertEqual(status["semantic"], "error")
        self.assertEqual(rows.items[0].id, event)


if __name__ == "__main__":
    unittest.main()
