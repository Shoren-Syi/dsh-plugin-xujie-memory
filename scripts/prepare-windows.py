"""Installer preflight. Uses only the local release after its SHA-256 check."""
import platform
import re
import sqlite3
import sys
import tarfile
import tempfile
from contextlib import closing
from pathlib import Path


def prepare(archive, data, backup):
    if sys.version_info[:2] != (3, 12) or platform.machine().lower() not in ("amd64", "x86_64"):
        raise SystemExit("This distribution requires CPython 3.12 x64, as shipped with DSH.")
    with tempfile.TemporaryDirectory(prefix="xujie-setup-") as tmp:
        stage = Path(tmp)
        # Only read the four expected regular files. No npm lifecycle scripts.
        zip_name = "runtime/win32-x64/cp312.zip"
        expected = {zip_name, zip_name + ".sha256", "lib/unpack_runtime.py", "lib/xujie_vectors.py"}
        with tarfile.open(archive, "r|gz") as tar:
            for member in tar:
                name = member.name.removeprefix("package/")
                if member.isfile() and name in expected:
                    (stage / Path(name).name).write_bytes(tar.extractfile(member).read())
                    expected.remove(name)
        if expected:
            raise SystemExit("Please use the Windows offline release.")
        digest = (stage / "cp312.zip.sha256").read_text(encoding="ascii").strip()
        if not re.fullmatch("[a-f0-9]{64}", digest):
            raise SystemExit("Missing checksum")
        runtime = data / "runtime" / ("cp312-" + digest[:16])
        sys.path.insert(0, str(stage))
        from unpack_runtime import main
        main(stage / "cp312.zip", digest, runtime)
        sys.path.insert(0, str(runtime / "pylibs"))
        import hippo.dsh_kernel  # noqa: F401
        from xujie_vectors import Encoder
        if Encoder(runtime / "semantic/bge").encode(["memory"]).shape != (1, 512):
            raise SystemExit("Semantic model test failed")
    backup.mkdir(parents=True, exist_ok=False)
    db = data / "mem.db"
    if db.is_file():
        with closing(sqlite3.connect(db.resolve().as_uri() + "?mode=ro", uri=True)) as source:
            with closing(sqlite3.connect(backup / "mem.db")) as dest:
                source.backup(dest, pages=128)
                if dest.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                    raise SystemExit("Backup failed integrity check")


if __name__ == "__main__":
    prepare(*(Path(s) for s in sys.argv[1:]))
