#!/usr/bin/env bash
# tierlist v2 — start the local server and open the app.
#   TIERLIST_PORT=9000 ./start.sh
set -u
DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="${TIERLIST_PORT:-8765}"
PIDFILE="$DIR/.tierlist2.pid"
LOGFILE="$DIR/.tierlist2.log"

PY="$(command -v python3 || command -v python)"
[ -z "$PY" ] && { echo "tierlist: Python 3 is required — run ./setup.sh (it can install Python for you) or see https://www.python.org/downloads/" >&2; exit 1; }

# Linux reads /proc; macOS has no /proc, so fall back to ps there.
is_ours() {
  [ -n "$1" ] && kill -0 "$1" 2>/dev/null || return 1
  if [ -r "/proc/$1/cmdline" ]; then
    tr '\0' ' ' < "/proc/$1/cmdline" 2>/dev/null | grep -q "server.py"
  else
    ps -p "$1" -o command= 2>/dev/null | grep -q "server.py"
  fi
}

# Open the browser: macOS `open`, Linux `xdg-open`, neither is fatal.
open_browser() {
  if command -v open >/dev/null 2>&1; then open "$1" >/dev/null 2>&1 &
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$1" >/dev/null 2>&1 &
  fi
}

if [ -f "$PIDFILE" ]; then
  OLD="$(tr -cd '0-9' < "$PIDFILE")"
  if is_ours "$OLD"; then
    URL="http://localhost:$PORT/"
    open_browser "$URL"
    echo "tierlist: already running (pid $OLD) — opening $URL"
    exit 0
  fi
  rm -f "$PIDFILE"
fi

mkdir -p "$DIR/data"
# setsid: survive the session that launched us (nohup alone is not enough when the
# parent shell's process group gets cleaned up)
if command -v setsid >/dev/null 2>&1; then
  setsid "$PY" "$DIR/server.py" "$PORT" </dev/null >"$LOGFILE" 2>&1 &
  SRV=$!
else
  nohup "$PY" "$DIR/server.py" "$PORT" </dev/null >"$LOGFILE" 2>&1 &
  SRV=$!
fi
for _ in $(seq 1 40); do
  curl -sf --max-time 1 "http://localhost:$PORT/api/health" >/dev/null && break
  kill -0 "$SRV" 2>/dev/null || { echo "tierlist: server died — see $LOGFILE" >&2; exit 1; }
  sleep 0.15
done
echo "$SRV" > "$PIDFILE"
URL="http://localhost:$PORT/"
open_browser "$URL"
echo "tierlist v2 on $URL"
