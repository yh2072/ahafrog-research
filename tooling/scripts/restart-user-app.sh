#!/bin/bash
# Restart the developer's own AhaFrog-Research window from a frozen copy.
#
# Several agents rebuild dist/app/staging (and rewrite its omni.ja) all the
# time. An app running straight out of staging has the files it reads lazily
# replaced underneath it, which surfaces as random "can't load" errors. So the
# app the person uses runs from a clone (APFS copy-on-write: instant, nearly
# no disk) of a staging build that was just built and smoke-tested, taken
# while holding the shared build lock.
#
# Its console output goes to /tmp/ahafrog-build/user-app.log, so an error the
# person sees can be read instead of guessed at.

set -u
cd "$(dirname "$0")/../.."
ROOT="$PWD"
LOCK=/tmp/ahafrog-build/af-build.lock
PROFILE="$ROOT/.ahafrog-dev-profile"
RUN_DIR="$ROOT/dist/app/user-run"
LOG=/tmp/ahafrog-build/user-app.log
SMOKE=/tmp/ahafrog-build/af-smoke.log

waited=0
until mkdir "$LOCK" 2>/dev/null; do
	sleep 5
	waited=$((waited + 5))
	if [ -d "$LOCK" ] && [ $(( $(date +%s) - $(stat -f %m "$LOCK") )) -gt 1500 ]; then
		echo "stale build lock (>25 min), taking it over"
		rmdir "$LOCK"
	fi
done
trap 'rmdir "$LOCK" 2>/dev/null' EXIT
echo "waited ${waited}s for the build lock"

if ! NODE_OPTIONS=--openssl-legacy-provider node tooling/js-build/build.js > /tmp/ahafrog-build/af-build.log 2>&1; then
	echo "build failed -- not restarting (see /tmp/ahafrog-build/af-build.log)"
	exit 1
fi
if ! dist/app/scripts/dir_build > /dev/null 2>&1; then
	echo "packaging failed -- not restarting"
	exit 1
fi
# The app must start and open a note; otherwise keep the window the person has
if ! CI=1 ZOTERO_TEST=1 tooling/test/runtests.sh -b noteExternalUpdate > "$SMOKE" 2>&1; then
	echo "smoke test failed -- not restarting (see $SMOKE)"
	grep -E "FAIL|Error loading" "$SMOKE" | head -5
	exit 1
fi
grep -E "tests passed" "$SMOKE"

# Freeze this build for the person's window
mkdir -p "$RUN_DIR"
NEXT="$RUN_DIR/AhaFrog-Research.next.app"
CURRENT="$RUN_DIR/AhaFrog-Research.app"
[ -e "$NEXT" ] && rm -rf "$RUN_DIR/AhaFrog-Research.next.app"
cp -cR "$ROOT/dist/app/staging/AhaFrog-Research.app" "$NEXT"

# Quit the running window gracefully
match="-no-remote -profile $PROFILE"
pid=$(pgrep -f -- "$match" | head -1)
if [ -n "$pid" ]; then
	kill -TERM "$pid"
	for _ in $(seq 1 30); do
		pgrep -f -- "$match" > /dev/null || break
		sleep 1
	done
fi

[ -e "$CURRENT" ] && rm -rf "$RUN_DIR/AhaFrog-Research.app"
mv "$NEXT" "$CURRENT"
nohup "$CURRENT/Contents/MacOS/zotero" -no-remote -profile "$PROFILE" -ZoteroDebugText > "$LOG" 2>&1 &
sleep 8
echo "app pid: $(pgrep -f -- "$match" | head -1)"
echo "running from $CURRENT; console log: $LOG"
