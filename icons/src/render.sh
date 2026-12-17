#!/bin/bash
# Render the extension icons from the SVG sources with headless Chrome.
# Usage: icons/src/render.sh   (run from the repo root)
set -e
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
SRC="$(cd "$(dirname "$0")" && pwd)"
OUT="$SRC/.."
TMP="$(mktemp -d)"
for size in 16 32 48 128; do
  svg=icon.svg
  if [ "$size" -le 32 ]; then svg=icon-small.svg; fi
  printf '<html><body style="margin:0"><img src="%s" width="%s" height="%s" style="display:block"></body></html>' \
    "file://$SRC/$svg" "$size" "$size" > "$TMP/page.html"
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --default-background-color=00000000 --allow-file-access-from-files \
    --user-data-dir="$TMP/profile" --window-size="$size,$size" \
    --screenshot="$OUT/icon-$size.png" "file://$TMP/page.html" >/dev/null 2>&1
done
rm -rf "$TMP"
