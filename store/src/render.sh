#!/bin/bash
# Render the Chrome Web Store images from the HTML sources with headless Chrome.
# demo-full.png is a real capture of demo.html made with the extension.
# Usage: store/src/render.sh
set -e
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
SRC="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"
render() { # name width height
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --allow-file-access-from-files --user-data-dir="$TMP/profile" --window-size="$2,$3" \
    --virtual-time-budget=2000 --screenshot="$SRC/../$1.png" "file://$SRC/$1.html" >/dev/null 2>&1
}
render screenshot-1 1280 800
render screenshot-2 1280 800
render promo-small 440 280
rm -rf "$TMP"
