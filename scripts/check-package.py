"""Check the actual lightweight npm archive before publication."""
import re
import subprocess
import tarfile
import tempfile
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = {
    "package.json", "cordis.patch.yml", "README.md", "LICENSE", "lib/index.js", "lib/client.js",
    "lib/review.html", "lib/review.js", "lib/xujie_kernel.py", "lib/privacy.js",
    "lib/xujie_vectors.py", "lib/xujie_feedback.py", "lib/xujie_eval.py", "lib/xujie_hybrid.py",
    "node_modules/yaml/package.json", "node_modules/yaml/LICENSE",
}
PERMITTED = re.compile(
    r"(?:lib/(?:qq/)?[a-zA-Z0-9_-]+\.(?:js|py|html)|package\.json|cordis\.patch\.yml|"
    r"README(?:\.en)?\.md|RELEASE\.md|LICENSE|docs/v2\.md|"
    r"docs/notices/(?:FlagEmbedding-LICENSE|Tokenizers-LICENSE|README\.md)|"
    r"node_modules/yaml/(?:[a-zA-Z0-9_.-]+/)*[a-zA-Z0-9_.-]+)"
)
SENSITIVE = re.compile(
    r"(?i)(?:[a-z]:[\\/]+users[\\/]+[a-z0-9_]+|/(?:users|home)/[\w.-]{2,}/"
    r"|sk-[a-z0-9_-]{18,}|(?:gh[pousr]_|npm_|github_pat_)[a-z0-9_]{25,}"
    r"|-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----|(?<!\d)1[3-9]\d{9}(?!\d)|@(?:qq|163|gmail)\.com)"
)


def check(path):
    files = set()
    with tarfile.open(path, "r:gz") as archive:
        for member in archive:
            name = member.name.removeprefix("package/")
            if (not member.isfile() or not member.name.startswith("package/") or ".." in name.split("/")
                    or not PERMITTED.fullmatch(name) or name in files):
                raise SystemExit(f"Unexpected package entry: {name}")
            files.add(name)
            data = archive.extractfile(member).read().decode("utf-8")
            if not name.startswith("node_modules/") and SENSITIVE.search(data):
                raise SystemExit(f"Possible sensitive material in {name}")
    if REQUIRED - files:
        raise SystemExit(f"Missing package entries: {sorted(REQUIRED - files)}")
    print(f"Checked {len(files)} files in {path.name}")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as dest:
        # npm 11 and 12 have different JSON output. Inspect the one file
        # actually created in our otherwise empty staging directory.
        subprocess.run([shutil.which("npm"), "pack", "--silent", "--ignore-scripts",
                        "--pack-destination", dest], cwd=ROOT, check=True)
        archives = list(Path(dest).glob("*.tgz"))
        if len(archives) != 1:
            raise SystemExit("Expected exactly one package archive")
        check(archives[0])
