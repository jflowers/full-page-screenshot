#!/bin/bash
# Build the Chrome Web Store upload zip from the committed files at HEAD.
# The manifest goes at the zip root; docs, icon sources and store assets
# are left out. Usage: store/build.sh   (from anywhere in the repo)
set -e
cd "$(git rev-parse --show-toplevel)"
version=$(python3 -c 'import json; print(json.load(open("manifest.json"))["version"])')
out="store/dist/full-page-screenshot-$version.zip"
mkdir -p store/dist
rm -f "$out"
git archive --format=zip -o "$out" HEAD \
  manifest.json background.js storage.js options.html options.js LICENSE \
  icons/icon-16.png icons/icon-32.png icons/icon-48.png icons/icon-128.png
echo "$out"
