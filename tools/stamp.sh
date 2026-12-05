#!/bin/sh
# Stamp a new build id into the game and version.txt so installed copies know to update.
set -e
cd "$(dirname "$0")/.."
B=$(date -u +%Y%m%d%H%M%S)
sed -i "s/const BUILD='[^']*'/const BUILD='$B'/" www/index.html
printf '%s\n' "$B" > www/version.txt
echo "build $B"
