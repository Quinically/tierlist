#!/usr/bin/env bash
# tierlist v2 — stop the local server.
set -u
DIR="$(cd "$(dirname "$0")" && pwd)"
PIDFILE="$DIR/.tierlist2.pid"
PORT="${TIERLIST_PORT:-8765}"

pid_is_ours() {
  if [ -r "/proc/$1/cmdline" ]; then
    tr '\0' ' ' < "/proc/$1/cmdline" 2>/dev/null | grep -q "server.py"
  else
    ps -p "$1" -o command= 2>/dev/null | grep -q "server.py"
  fi
}

if [ -f "$PIDFILE" ]; then
  PID="$(tr -cd '0-9' < "$PIDFILE")"
  if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then
    if pid_is_ours "$PID"; then
      kill "$PID" 2>/dev/null
      for _ in $(seq 1 20); do kill -0 "$PID" 2>/dev/null || break; sleep 0.1; done
      kill -9 "$PID" 2>/dev/null || true
      echo "tierlist: stopped $PID"
    else
      echo "tierlist: pid $PID is not our server — leaving it alone"
    fi
  fi
  rm -f "$PIDFILE"
fi
pgrep -af "server.py $PORT" | awk '{print $1}' | while read -r p; do
  tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null | grep -q "$DIR/server.py" && kill "$p" 2>/dev/null && echo "tierlist: stopped stray $p"
done
exit 0
