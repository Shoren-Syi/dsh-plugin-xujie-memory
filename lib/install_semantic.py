"""Explicit one-click download. Does not read or upload the memory database."""
import argparse
import importlib.util
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

from xujie_vectors import REVISION, validate


def install(folder):
    folder.mkdir(parents=True, exist_ok=True)
    env = {**os.environ, "PIP_DISABLE_PIP_VERSION_CHECK": "1", "PIP_NO_INPUT": "1"}
    env.pop("PYTHONPATH", None)
    with tempfile.TemporaryDirectory(dir=folder, prefix=".install-") as temp:
        stage = Path(temp)
        model = stage / "bge"
        model.mkdir()
        for name in ("tokenizer.json", "onnx/model_quantized.onnx"):
            url = f"https://huggingface.co/Xenova/bge-small-zh-v1.5/resolve/{REVISION}/{name}"
            with urllib.request.urlopen(url, timeout=75) as r, (model / Path(name).name).open("wb") as out:
                shutil.copyfileobj(r, out)
        validate(model)
        deps = stage / ("py%d%d" % sys.version_info[:2])
        py = sys.executable
        if not importlib.util.find_spec("pip"):
            subprocess.run([py, "-m", "venv", str(stage / "venv")], env=env, check=True, timeout=60)
            py = str(stage / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python"))
        subprocess.run([py, "-m", "pip", "install", "--only-binary=:all:", "--target", str(deps),
                        "onnxruntime>=1.19,<2", "numpy>=1.26,<3", "tokenizers>=0.19,<1"],
                       env=env, check=True, timeout=360)
        # Verify a real forward pass with exactly the new dependencies.
        subprocess.run([sys.executable, "-S", "-c",
                        "from xujie_vectors import Encoder; from pathlib import Path; "
                        "assert Encoder(Path('bge')).encode(['test']).shape == (1,512)"],
                       cwd=stage, env={**env, "PYTHONPATH": str(Path(__file__).resolve().parent)},
                       check=True, timeout=40)
        # Keep old directories until both renames succeed. They may be in use
        # by a different DSH profile, especially on Windows.
        previous = []
        moved = []
        try:
            for src in (deps, model):
                dest = folder / src.name
                if dest.exists():
                    old = folder / (src.name + ".previous-" + stage.name)
                    dest.rename(old)
                    previous.append((dest, old))
                src.rename(dest)
                moved.append((dest, src))
        except OSError:
            for dest, src in reversed(moved):
                dest.rename(src)
            for dest, old in previous:
                old.rename(dest)
            raise
        for _, old in previous:
            shutil.rmtree(old, ignore_errors=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", default="~/.hippo/mem.db")
    args = parser.parse_args()
    install(Path(args.db).expanduser().resolve().parent / "semantic")
    print("Local BGE ready")
