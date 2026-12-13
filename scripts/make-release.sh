#!/usr/bin/env bash
# Build a plain release zip (dist/tierlist-<version>.zip) that anyone can
# download, unzip, and run — no build step, no Electron, just Python 3 and
# a browser. The zip contains only the app: no data/, no keys, no tests.
#   ./scripts/make-release.sh
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VER="$(tr -d '[:space:]' < "$ROOT/VERSION")"
NAME="tierlist-$VER"
STAGE="$ROOT/dist/$NAME"
rm -rf "$STAGE" "$ROOT/dist/$NAME.zip"
mkdir -p "$STAGE"
for f in server.py start.sh stop.sh start.bat stop.bat setup.sh setup.bat README.md LICENSE VERSION tierlist2.svg tierlist2.ico tierlist2.desktop; do
  cp "$ROOT/$f" "$STAGE/"
done
cp -R "$ROOT/src" "$ROOT/seed" "$STAGE/"
cp -R "$ROOT/scripts" "$STAGE/" 2>/dev/null || true
python3 - "$STAGE" "$ROOT/dist/$NAME.zip" <<'PY'
import sys, zipfile
from pathlib import Path
stage, out = Path(sys.argv[1]), Path(sys.argv[2])
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for p in sorted(stage.rglob("*")):
        if p.is_file():
            z.write(p, p.relative_to(stage.parent))
print(f"wrote {out} ({out.stat().st_size // 1024} KB)")
PY
echo "attach dist/$NAME.zip to a GitHub release with tag v$VER"
