#!/usr/bin/env bash
# tierlist — one-step desktop icon setup (Linux + macOS).
# Run once after unzipping:  ./setup.sh
# Creates a "Tierlist" launcher that starts the app (loading/unloading is
# handled by start.sh + the tab-close watchdog, same as ./start.sh).
# Remove anytime: delete the desktop entry / .app this script creates.
set -eu
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
chmod +x "$APP_DIR/start.sh" "$APP_DIR/stop.sh" 2>/dev/null || true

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
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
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
