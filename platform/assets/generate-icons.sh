#!/usr/bin/env bash
# Generate platform icons from the canonical brand mark at assets/icon.png
# Run from the repository root:
#   bash platform/assets/generate-icons.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC="$ROOT/platform/assets/icon.png"

if [[ ! -f "$SRC" ]]; then
	echo "Missing source icon: $SRC" >&2
	exit 1
fi

if ! command -v sips >/dev/null 2>&1; then
	echo "This script requires macOS 'sips'." >&2
	exit 1
fi

echo "Source: $SRC"

# --- Linux PNG sizes (app/linux/icons) ---
mkdir -p "$ROOT/dist/app/linux/icons"
for size in 32 64 128; do
	out="$ROOT/dist/app/linux/icons/icon${size}.png"
	sips -z "$size" "$size" "$SRC" --out "$out" >/dev/null
	echo "Wrote $out"
done

# --- macOS .icns (app/mac/AppIcon.icns) ---
ICONSET="$ROOT/platform/assets/.AppIcon.iconset"
rm -rf "$ICONSET"
mkdir -p "$ICONSET"

# iconutil expects specific filenames
declare -a MAC_SIZES=(16 32 128 256 512)
for size in "${MAC_SIZES[@]}"; do
	sips -z "$size" "$size" "$SRC" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
	double=$((size * 2))
	sips -z "$double" "$double" "$SRC" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
done

if ! command -v iconutil >/dev/null 2>&1; then
	echo "iconutil not found; skipped AppIcon.icns" >&2
else
	iconutil -c icns "$ICONSET" -o "$ROOT/dist/app/mac/AppIcon.icns"
	echo "Wrote $ROOT/dist/app/mac/AppIcon.icns"
fi
rm -rf "$ICONSET"

# --- Optional: refresh current staging app icon if present ---
# APP_NAME per dist/app/config.sh -- the fork is AhaFrog-Research.app
STAGING_APP="$ROOT/dist/app/staging/AhaFrog-Research.app"
if [[ -d "$STAGING_APP/Contents/Resources" && -f "$ROOT/dist/app/mac/AppIcon.icns" ]]; then
	cp "$ROOT/dist/app/mac/AppIcon.icns" "$STAGING_APP/Contents/Resources/AppIcon.icns"
	echo "Updated staging AppIcon.icns"
fi

# --- Windows .ico ---
# Built here rather than through ImageMagick. The old branch skipped the icon
# entirely when `magick` was missing, so every machine without it shipped a
# Windows build carrying whatever icon was there before -- silently.
ICO_TMP="$ROOT/platform/assets/.ico"
rm -rf "$ICO_TMP"
mkdir -p "$ICO_TMP" "$ROOT/dist/app/win"
ICO_PNGS=()
for size in 16 32 48 64 128 256; do
	sips -z "$size" "$size" "$SRC" --out "$ICO_TMP/${size}.png" >/dev/null
	ICO_PNGS+=("$ICO_TMP/${size}.png")
done
python3 "$ROOT/tooling/scripts/make-ico.py" \
	"$ROOT/dist/app/win/AhaFrog-Research.ico" "${ICO_PNGS[@]}"
rm -rf "$ICO_TMP"

echo "Done. Rebuild the app so staging picks up names + icons."
