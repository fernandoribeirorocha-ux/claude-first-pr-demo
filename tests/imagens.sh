#!/bin/sh
# Converte cada tests/out/*/deck.pptx em PNG (arquivo-NN.png), ao lado das prévias (previa-NN.png).
# Precisa de soffice (LibreOffice) e pdftoppm. Rode depois de `npm test`.
set -e
cd "$(dirname "$0")/out"
for dir in ${*:-*/}; do
  [ -f "$dir/deck.pptx" ] || continue
  rm -f "$dir"/arquivo-*.png
  soffice --headless --convert-to pdf --outdir "$dir" "$dir/deck.pptx" >/dev/null 2>&1
  pdftoppm -r 80 -png "$dir/deck.pdf" "$dir/arquivo"
  echo "$dir $(ls "$dir"/arquivo-*.png | wc -l) slides"
done
