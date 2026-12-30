"""Optional offline Chinese embeddings. No network calls during indexing or recall."""
from __future__ import annotations

import hashlib
import os
import sqlite3
import sys
import threading
from collections import OrderedDict
from pathlib import Path

MODEL_HASH = "15b717c382bcb518ba457b93ea6850ede7f4f1cd8937454aa06972366cd19bcc"
TOKENIZER_HASH = "48cea5d44424912a6fd1ea647bf4fe50b55ab8b1e5879c3275f80e339e8fae26"
REVISION = "75c43b069aac4d136ba6bc1122f995fedcfd2781"


def model_dir(db):
    return Path(os.getenv("XUJIE_MODEL_DIR") or Path(db).parent / "semantic" / "bge")


def document_text(summary, raw, keywords):
    return (summary or raw[:160])[:240] + " " + keywords[:140]


def validate(path):
    for file, expected in [("tokenizer.json", TOKENIZER_HASH), ("model_quantized.onnx", MODEL_HASH)]:
        with (path / file).open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != expected:
                raise ValueError("语义模型文件校验失败，请重新安装")


class Encoder:
    """A bounded per-process vector cache. A content change always creates a new key."""
    def __init__(self, folder):
        validate(folder)
        deps = folder.parent / ("py%d%d" % sys.version_info[:2])
        if deps.is_dir() and str(deps) not in sys.path:
            sys.path.append(str(deps))
        import numpy as np
        import onnxruntime as ort
        from tokenizers import Tokenizer
        self.np = np
        self.tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))
        self.tokenizer.enable_truncation(max_length=128)
        self.tokenizer.enable_padding()
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        options.inter_op_num_threads = 1
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        self.session = ort.InferenceSession(str(folder / "model_quantized.onnx"), options,
                                            providers=["CPUExecutionProvider"])
        self.cache = OrderedDict()
        self.lock = threading.Lock()

    def encode(self, texts):
        np = self.np
        rows = self.tokenizer.encode_batch(texts)
        feed = {name: np.asarray([getattr(r, attr) for r in rows], dtype=np.int64)
                for name, attr in (("input_ids", "ids"), ("attention_mask", "attention_mask"),
                                   ("token_type_ids", "type_ids"))}
        vectors = self.session.run(None, feed)[0][:, 0, :].copy()
        return vectors / np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-9)

    def scores(self, query, documents, *, full=False, background=True):
        if not documents:
            return {}, 0
        # A cold large session should not hold up the first token. Fill a small
        # batch synchronously and populate remaining vectors in the background.
        pairs = [(key, text, hashlib.sha256(text.encode()).digest()) for key, text in documents.items()]
        available, missing = {}, []
        with self.lock:
            for key, text, digest in pairs:
                if digest in self.cache:
                    self.cache.move_to_end(digest)
                    available[key] = self.cache[digest]
                else:
                    missing.append((key, text, digest))
        batch = missing if full else missing[:12]
        self._fill(batch, available)
        if background and not full and len(missing) > len(batch):
            self._schedule(missing[len(batch):])
        if not available:
            return {}, 0
        q = self.encode([query[:384]])[0]
        scores = self.np.stack(list(available.values())) @ q
        return {k: float(v) for k, v in zip(available, scores)}, len(available)

    def _fill(self, pairs, output):
        for start in range(0, len(pairs), 12):
            batch = pairs[start:start + 12]
            vecs = self.encode([text for _, text, _ in batch])
            with self.lock:
                for (key, _, digest), vec in zip(batch, vecs):
                    output[key] = vec
                    self.cache[digest] = vec.copy()
                    if len(self.cache) > 4096:
                        self.cache.popitem(last=False)

    def _schedule(self, pairs):
        with self.lock:
            if getattr(self, "building", False):
                return
            self.building = True

        def build():
            try:
                self._fill(pairs[:4096], {})
            finally:
                with self.lock:
                    self.building = False
        threading.Thread(target=build, name="xujie-local-index", daemon=True).start()


class SemanticIndex:
    def __init__(self, db, enabled=True):
        self.db = None
        self.building = self.pending = self.cache_error = self.persistent = self.stopping = False
        self.queue = threading.Lock()
        self.folder = model_dir(db)
        self.encoder = None
        self.loaded = threading.Event()
        self.status = "missing" if enabled else "disabled"
        self.lock = threading.Lock()

    def load(self):
        if self.status == "disabled" or not self.folder.is_dir():
            return
        with self.lock:
            if self.encoder is not None:
                return
            self.status = "loading"
            try:
                self.encoder = Encoder(self.folder)
                self.status = "ready"
            except Exception:
                self.status = "error"
            finally:
                self.loaded.set()

    def wait_for_encoder(self, timeout=1.15):
        # The first user turn can arrive before ONNX finishes loading.
        # Do not wait for indexing, and never stall on missing files.
        if self.status == "loading":
            self.loaded.wait(timeout)
        return self.status == "ready"

    def _live(self, store):
        return self.db is not None and Path(store.cfg.db_path).resolve() == self.db

    def warm(self, db=None):
        if not self.folder.is_dir() or self.status == "disabled":
            return
        self.db = Path(db).resolve() if db else None
        if self.encoder is None:
            self.loaded.clear()
            self.status = "loading"
        self.refresh()

    def refresh(self):
        if not self.db or self.status in ("missing", "disabled", "error"):
            return
        with self.queue:
            self.pending = True
            if self.building:
                return
            self.building = True
        threading.Thread(target=self._prepare, name="xujie-local-index", daemon=True).start()

    def _prepare(self):
        # Never hold a SQLite write lock while tokenizing or doing inference.
        # Each batch is checked again on insertion in case the event changed.
        try:
            self.load()
            while self.encoder:
                with self.queue:
                    self.pending = False
                self._update()
                with self.queue:
                    if not self.pending:
                        self.building = False
                        return
        except Exception:
            # A locked/busy index must not disable the on-demand encoder.
            self.cache_error = True
        with self.queue:
            self.building = False

    def _update(self):
        conn = sqlite3.connect(self.db.as_uri() + "?mode=rw", uri=True, timeout=2)
        try:
            conn.execute("PRAGMA foreign_keys=ON")
            conn.executescript("""
                CREATE TABLE IF NOT EXISTS xujie_vectors(
                    event_id INTEGER PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
                    revision TEXT NOT NULL, digest BLOB NOT NULL, vector BLOB NOT NULL);
                CREATE TRIGGER IF NOT EXISTS xujie_vector_invalidate
                AFTER UPDATE OF summary,keywords,raw,archived,superseded_by ON events
                BEGIN DELETE FROM xujie_vectors WHERE event_id=OLD.id; END;
                CREATE TRIGGER IF NOT EXISTS xujie_vector_delete
                AFTER DELETE ON events BEGIN DELETE FROM xujie_vectors WHERE event_id=OLD.id; END;
            """)
            self.persistent = True
            self.cache_error = False
            encoder = self.encoder
            cursor = 2**63-1
            while not self.stopping:
                rows = conn.execute("""SELECT e.id,e.summary,substr(e.raw,1,160),e.keywords
                    FROM events e LEFT JOIN xujie_vectors v ON e.id=v.event_id
                    WHERE e.id<? AND (v.event_id IS NULL OR v.revision<>? OR length(v.vector)<>1024)
                    AND e.archived=0 AND e.superseded_by IS NULL
                    AND e.kind NOT IN ('idle','raw','regret','giveup')
                    ORDER BY e.id DESC LIMIT 120""", (cursor, MODEL_HASH)).fetchall()
                if not rows:
                    break
                cursor = rows[-1][0]
                for i in range(0, len(rows), 12):
                    if self.stopping:
                        return
                    chunk = rows[i:i+12]
                    texts = [document_text(*r[1:]) for r in chunk]
                    vectors = encoder.encode(texts)
                    params = []
                    for record, text, vector in zip(chunk, texts, vectors):
                        digest = hashlib.sha256(text.encode()).digest()
                        params.append((MODEL_HASH, digest, vector.astype("<f2").tobytes(), *record))
                    with conn:
                        conn.executemany("""INSERT OR REPLACE INTO xujie_vectors(event_id,revision,digest,vector)
                            SELECT id,?,?,? FROM events WHERE id=? AND summary=? AND substr(raw,1,160)=?
                            AND keywords=? AND archived=0 AND superseded_by IS NULL""", params)
        finally:
            conn.close()

    def top_events(self, store, session, query, pool, limit):
        if not self.persistent or not self._live(store):
            return None
        encoder = self.encoder
        valid = set(pool)
        try:
            rows = store.conn.execute(
                "SELECT v.event_id,v.vector FROM xujie_vectors v JOIN events e ON e.id=v.event_id "
                "WHERE e.session=? AND e.archived=0 AND v.revision=? AND length(v.vector)=1024",
                (session, MODEL_HASH))
            scores = {}
            np = encoder.np
            q = encoder.encode([query[:384]])[0]
            while batch := rows.fetchmany(512):
                pairs = [(r[0], r[1]) for r in batch if r[0] in valid]
                if not pairs:
                    continue
                matrix = np.frombuffer(b"".join(r[1] for r in pairs), dtype="<f2").reshape(-1, 512)
                values = np.einsum("ij,j->i", matrix.astype("float32"), q)
                scores.update((p[0], float(v)) for p, v in zip(pairs, values))
            return sorted(scores, key=scores.get, reverse=True)[:limit]
        except (ValueError, sqlite3.Error):
            return None

    def event_scores(self, store, query, documents, *, full=False):
        if not self.persistent or not self._live(store):
            return self.scores(query, documents, full=full)
        encoder = self.encoder
        ids = list(documents)
        to_cache = {}
        try:
            for start in range(0, len(ids), 400):
                chunk = ids[start:start+400]
                for row in store.conn.execute(
                        "SELECT event_id,digest,vector FROM xujie_vectors WHERE revision=? "
                        "AND length(vector)=1024 AND event_id IN (" + ",".join("?" * len(chunk)) + ")",
                        [MODEL_HASH, *chunk]):
                    if row[1] == hashlib.sha256(documents[row[0]].encode()).digest():
                        to_cache[row[1]] = encoder.np.frombuffer(row[2], dtype="<f2").astype("float32")
            with encoder.lock:
                encoder.cache.update(to_cache)
                while len(encoder.cache) > 4096:
                    encoder.cache.popitem(last=False)
        except sqlite3.Error:
            self.cache_error = True
        result = self.scores(query, documents, full=full, background=False)
        if not full and result[1] < len(documents) and not self.building:
            self.refresh()
        return result

    def scores(self, query, documents, *, full=False, background=True):
        if self.status == "ready" and self.encoder is not None:
            try:
                return self.encoder.scores(query, documents, full=full, background=background)
            except Exception:
                self.status = "error"
        return {}, 0
