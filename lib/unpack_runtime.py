"""Stage the optional CPython 3.12 Windows runtime in the plugin data directory."""
import hashlib
import os
import struct
import sys
import tempfile
import zipfile
from pathlib import Path


def extended_path(path):
    """Use Win32 extended paths even if long paths are disabled by policy."""
    value = os.path.abspath(path)
    if os.name != "nt" or value.startswith("\\\\?\\"):
        return Path(value)
    if value.startswith("\\\\"):
        return Path("\\\\?\\UNC\\" + value[2:])
    return Path("\\\\?\\" + value)


def main(archive, expected, target):
    if os.name != "nt" or sys.version_info[:2] != (3, 12) or struct.calcsize("P") != 8:
        raise SystemExit(2)
    target = extended_path(target)
    if (target / ".ready").is_file():
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    with extended_path(archive).open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != expected:
            raise ValueError("Offline bundle failed verification")
        source.seek(0)
        with tempfile.TemporaryDirectory(dir=target.parent, prefix=".xujie-") as tmp:
            stage = Path(tmp) / "files"
            stage.mkdir()
            with zipfile.ZipFile(source) as zf:
                for item in zf.infolist():
                    dest = (stage / item.filename).resolve()
                    if not dest.is_relative_to(stage.resolve()) or ":" in item.filename:
                        raise ValueError("Invalid file path in offline distribution")
                zf.extractall(stage)
            for entry in ("pylibs/hippo/dsh_kernel.py", "semantic/bge/tokenizer.json",
                          "semantic/bge/model_quantized.onnx", "semantic/py312/onnxruntime/__init__.py"):
                if not (stage / entry).is_file():
                    raise ValueError("Incomplete offline bundle")
            (stage / ".ready").write_text(expected, encoding="ascii")
            try:
                stage.rename(target)
            except OSError:
                if not (target / ".ready").is_file():
                    raise  # Never delete an existing environment on an error.


if __name__ == "__main__":
    main(*sys.argv[1:])
