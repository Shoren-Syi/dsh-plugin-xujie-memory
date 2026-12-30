"""Build optional CPython 3.12/Windows x64 assets from a CLEAN installation.

Pass a staging directory with only fresh pip --target packages in pylibs/ and
semantic/py312/ and the pinned model under semantic/bge/. Never zip a profile.
"""
import argparse
import hashlib
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "lib"))
from xujie_vectors import validate

# File allowlists prevent a profile, credentials, or unrelated packages
# accidentally entering the distributable. Only the tokenizer's offline
# encode path is needed. The hub client and its network stack are excluded.
CORE = set("""_yaml annotated_doc annotated_types anyio certifi click fastapi h11 hippo hippo_proxy
    httpcore httpx idna opentelemetry opentelemetry_api pydantic pydantic_core pyyaml starlette
    typing_extensions.py typing_extensions typing_inspection tzdata uvicorn yaml colorama""".split())
VECTOR = set("flatbuffers google numpy numpy.libs onnxruntime packaging protobuf tokenizers".split())


def package_files(folder, allow):
    for entry in sorted(folder.iterdir()):
        name = entry.name
        if name.endswith(".dist-info"):
            name = name.split("-")[0]
        if name not in allow:
            continue
        for file in (sorted(entry.rglob("*")) if entry.is_dir() else (entry,)):
            if (not file.is_file() or file.is_symlink() or not file.resolve().is_relative_to(folder.resolve())):
                continue
            parts = file.relative_to(folder).parts
            if parts[0] == "onnxruntime" and len(parts) > 2 and parts[1] != "capi":
                continue  # Offline inference only, never bundle example datasets or conversion tools.
            if set(parts).intersection({"tests", "testing", "__pycache__", "examples", ".pytest_cache", "datasets", "testdata"}):
                continue
            if file.suffix in {".pyc", ".pyo", ".db", ".log", ".exe"} or file.name in {"RECORD", "direct_url.json"}:
                continue
            yield file


def build(stage, output):
    validate(stage / "semantic/bge")
    if not (stage / "pylibs/hippo/dsh_kernel.py").is_file():
        raise ValueError("Kernel is missing")
    if not (stage / "pylibs/pydantic_core/_pydantic_core.cp312-win_amd64.pyd").is_file():
        raise ValueError("Expected Windows x64 CPython 3.12 files")
    output.mkdir(parents=True, exist_ok=True)
    archive = output / "cp312.zip"
    files = list(package_files(stage / "pylibs", CORE))
    files.extend(package_files(stage / "semantic/py312", VECTOR))
    files.extend(stage / "semantic/bge" / name for name in ("model_quantized.onnx", "tokenizer.json"))
    with zipfile.ZipFile(archive, "w") as zf:
        for file in files:
            dest = file.relative_to(stage).as_posix()
            zf.writestr(zipfile.ZipInfo(dest), file.read_bytes(), zipfile.ZIP_DEFLATED, compresslevel=5)
        for file in sorted((ROOT / "docs/notices").iterdir()):
            if file.is_file():
                zf.writestr(zipfile.ZipInfo("notices/" + file.name), file.read_bytes(), zipfile.ZIP_DEFLATED)
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    archive.with_suffix(".zip.sha256").write_text(digest + "\n", encoding="ascii")
    print(f"{len(files)} files, {archive.stat().st_size/2**20:.1f} MiB, SHA-256 {digest}")


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--stage", type=Path, required=True)
    cli.add_argument("--output", type=Path, default=ROOT / "runtime/win32-x64")
    args = cli.parse_args()
    build(args.stage.resolve(), args.output.resolve())
