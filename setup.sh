#!/usr/bin/env bash
# tierlist — one-step desktop icon setup (Linux + macOS).
# Run once after unzipping:  ./setup.sh
# Creates a "Tierlist" launcher that starts the app (loading/unloading is
# handled by start.sh + the tab-close watchdog, same as ./start.sh).
# Remove anytime: delete the desktop entry / .app this script creates.
set -eu
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
chmod +x "$APP_DIR/start.sh" "$APP_DIR/stop.sh" 2>/dev/null || true

# Foolproofing: tierlist needs Python 3.9+. If it's missing, try the
# platform's own installer (may ask for sudo / an admin prompt), then
# re-check. Worst case we print the python.org fallback and stop here,
# before creating any half-broken launcher.
ensure_python() {
  if command -v python3 >/dev/null 2>&1 && python3 -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 9) else 1)' 2>/dev/null; then
    return 0
  fi
  echo "tierlist needs Python 3.9+ — not found here yet. Trying to install it..."
  case "$(uname -s)" in
    Darwin)
      # Downloaded files carry quarantine; clear it for this folder so
      # Gatekeeper doesn't nag about the scripts/.app inside it.
      xattr -dr com.apple.quarantine "$APP_DIR" 2>/dev/null || true
      if command -v brew >/dev/null 2>&1; then
        brew install python || true
      elif command -v xcode-select >/dev/null 2>&1; then
        xcode-select --install || true
        echo "Finish the Apple install prompt, wait for it to complete, then run ./setup.sh again."
        return 1
      fi
      ;;
    *)
      if command -v apt-get >/dev/null 2>&1; then
        sudo apt-get update && sudo apt-get install -y python3 || true
      elif command -v dnf >/dev/null 2>&1; then
        sudo dnf install -y python3 || true
      elif command -v pacman >/dev/null 2>&1; then
        sudo pacman -S --needed python || true
      elif command -v apk >/dev/null 2>&1; then
        sudo apk add python3 || true
      fi
      ;;
  esac
  command -v python3 >/dev/null 2>&1 && python3 -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 9) else 1)' 2>/dev/null
}
ensure_python || { echo "Install Python 3 from https://www.python.org/downloads/ (or your package manager), then re-run ./setup.sh."; exit 1; }

case "$(uname -s)" in
  Darwin)
    # Build a small .app bundle inside the app folder and link it into
    # ~/Applications so it shows up in Launchpad/Finder like a normal app.
    BUNDLE="$APP_DIR/tierlist.app"
    mkdir -p "$BUNDLE/Contents/MacOS" "$BUNDLE/Contents/Resources" "$HOME/Applications"
    cat > "$BUNDLE/Contents/MacOS/tierlist-launcher" <<EOF
#!/bin/sh
exec "$APP_DIR/start.sh"
EOF
    chmod +x "$BUNDLE/Contents/MacOS/tierlist-launcher"
    cat > "$BUNDLE/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>tierlist</string>
  <key>CFBundleDisplayName</key><string>tierlist</string>
  <key>CFBundleExecutable</key><string>tierlist-launcher</string>
  <key>CFBundleIdentifier</key><string>local.tierlist.app</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.2.0</string>
  <key>LSMinimumSystemVersion</key><string>10.13</string>
</dict>
</plist>
PLIST
    # Icon: best effort (needs iconutil + an SVG rasterizer); the app works
    # fine with the generic icon if this step is unavailable.
    if command -v iconutil >/dev/null 2>&1; then
      ICONSET="$(mktemp -d)"
      for sz in 16 32 64 128 256 512; do
        if command -v magick >/dev/null 2>&1; then
          magick -background none "$APP_DIR/tierlist2.svg" -resize "${sz}x${sz}" "$ICONSET/icon_${sz}x${sz}.png" 2>/dev/null || true
          [ -f "$ICONSET/icon_${sz}x${sz}.png" ] && cp "$ICONSET/icon_${sz}x${sz}.png" "$ICONSET/icon_${sz}x${sz}@2x.png" 2>/dev/null || true
        fi
      done
      if [ -f "$ICONSET/icon_256x256.png" ]; then
        iconutil -c icns "$ICONSET" -o "$BUNDLE/Contents/Resources/tierlist.icns" 2>/dev/null || true
        if [ -f "$BUNDLE/Contents/Resources/tierlist.icns" ]; then
          # Point the bundle at its icon.
          python3 - "$BUNDLE/Contents/Info.plist" <<'PY' 2>/dev/null || true
import sys
p = sys.argv[1]
t = open(p).read()
t = t.replace("</dict>", "  <key>CFBundleIconFile</key><string>tierlist.icns</string>\n</dict>")
open(p, "w").write(t)
PY
        fi
      fi
      rm -rf "$ICONSET"
    fi
    ln -sfn "$BUNDLE" "$HOME/Applications/tierlist.app"
    echo "tierlist: created $BUNDLE and linked it into ~/Applications."
    echo "Launch it from Launchpad/Finder (search 'tierlist'), or double-click tierlist.app in this folder."
    ;;
  *)
    # Linux (and anything else): a .desktop entry in your applications
    # menu, copied to the Desktop too when that folder exists.
    DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
    APPS_DIR="$DATA_HOME/applications"
    mkdir -p "$APPS_DIR"
    ENTRY="$APPS_DIR/tierlist.desktop"
    cat > "$ENTRY" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=Tierlist
GenericName=Watchlist Poster Wall
Comment=Your watchlist as a poster wall — scored your way, saved to one file
Exec="$APP_DIR/start.sh"
Icon=$APP_DIR/tierlist2.svg
Terminal=false
StartupNotify=true
Categories=AudioVideo;Video;
Keywords=tierlist;watchlist;anime;series;films;ratings;tmdb;
EOF
    chmod +x "$ENTRY"
    if [ -d "$HOME/Desktop" ]; then
      cp "$ENTRY" "$HOME/Desktop/tierlist.desktop"
      chmod +x "$HOME/Desktop/tierlist.desktop"
      echo "tierlist: desktop icon placed on your Desktop (allow launching if your desktop asks)."
    fi
    command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
    echo "tierlist: launcher installed at $ENTRY"
    echo "Find 'Tierlist' in your app menu, or run $APP_DIR/start.sh directly."
    ;;
esac
