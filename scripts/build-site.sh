#!/bin/sh
# Builds the public site into dist/ for Render (Build command: sh scripts/build-site.sh,
# Publish directory: dist). Only the files listed here are published, so the admin
# app's code, the workflow, scripts and the original gallery photos stay private.
# Top-level web files (*.html, *.txt, *.xml, *.webmanifest, *.ico) are copied
# automatically; a new folder the site needs must be added to DIRS below.
set -eu
cd "$(dirname "$0")/.."

DIRS="css js assets galeria/web galeria/mini"

rm -rf dist
mkdir -p dist/galeria

for f in *.html *.txt *.xml *.webmanifest *.ico; do
  if [ -f "$f" ]; then cp "$f" dist/; fi
done
for d in $DIRS; do
  if [ -d "$d" ]; then mkdir -p "dist/$d" && cp -R "$d/." "dist/$d/"; fi
done
if [ -f galeria/galeria.json ]; then cp galeria/galeria.json dist/galeria/; fi
# Approved reviews only; pending ones (avaliacoes/pendentes.json) stay private
mkdir -p dist/avaliacoes
if [ -f avaliacoes/aprovadas.json ]; then cp avaliacoes/aprovadas.json dist/avaliacoes/; fi

# Originals of the logo are not needed on the site
rm -rf dist/assets/logo/source

echo "Built dist/:"
find dist -type f | sort
