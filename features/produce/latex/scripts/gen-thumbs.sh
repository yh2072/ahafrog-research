#!/bin/sh
# Dev-time: compile every LaTeX template against the local TeX Live and render
# page 1 to templates/<id>/thumb.png. Needs latexmk and poppler's pdftoppm.
# The PNGs are committed, so the app build never needs TeX.
set -e
HERE=$(cd "$(dirname "$0")/.." && pwd)
T=$HERE/templates
WORK=$(mktemp -d)
export PATH=/Library/TeX/texbin:$PATH
for d in "$T"/*/; do
	id=$(basename "$d")
	[ "$id" = _shared ] && continue
	[ -f "$d/main.tex" ] || continue
	mkdir -p "$WORK/$id/figures"
	cp "$d/main.tex" "$WORK/$id/"
	cp "$T/_shared/sample.bib" "$WORK/$id/"
	cp "$T/_shared/figures/example.pdf" "$WORK/$id/figures/"
	printf '%% empty\n' > "$WORK/$id/refs.bib"
	# A conference style file is published under no licence and so is not in
	# the repository: fetch it the way the app does, or leave the thumb alone
	node "$HERE/scripts/fetch-styles.mjs" "$id" "$WORK/$id" || { echo "$id skipped (no style file)"; continue; }
	engine=-pdf
	case $id in ctex*) engine=-xelatex ;; esac
	(cd "$WORK/$id" && latexmk $engine -interaction=nonstopmode -outdir=build main.tex > /dev/null 2>&1)
	pdftoppm -png -r 36 -f 1 -l 1 -singlefile "$WORK/$id/build/main.pdf" "$d/thumb"
	echo "$id ok"
done
rm -rf "$WORK"

# Word templates: generate them, then render page 1 with an isolated
# LibreOffice profile (soffice), to templates/word/<id>.png
if command -v soffice > /dev/null; then
	WORD=$(mktemp -d)
	node "$HERE/scripts/gen-word.mjs" "$WORD"
	(cd "$WORD" && soffice -env:UserInstallation=file://$WORD/lo --headless --convert-to pdf *.docx > /dev/null 2>&1)
	for pdf in "$WORD"/*.pdf; do
		id=$(basename "$pdf" .pdf)
		pdftoppm -png -r 36 -f 1 -l 1 -singlefile "$pdf" "$T/word/$id"
		echo "word/$id ok"
	done
	rm -rf "$WORD"
fi
