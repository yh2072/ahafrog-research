#!/bin/bash
# Run Mocha tests in a private clone of dist/app, so dist/app/staging (the user's
# running app) is never rebuilt and several sessions can test at once.
#
#   tooling/test/isotest.sh <name> <runtests flags and test names...>
#
# <name> is a short tag of your own (e.g. "note"); the log is written to
# /tmp/isotest-<name>.log. Exits non-zero when the run fails.
set -u
cd "$(dirname "$0")/../.."
NAME="$1"; shift
LOG="/tmp/isotest-$NAME.log"
APP="dist/app-test-$NAME"
RUNNER="tooling/test/.runtests-isolated-$NAME.sh"
LOCK="dist/.isotest-build.lock"
. dist/app/config.sh

# The lock covers everything that reads or writes the shared dist/build: this
# run's JS build, and -- further down -- the staged app's dir_build, whose
# prepare_build rsyncs dist/build wholesale. Releasing it after the JS build
# was not enough: with two runs in flight, one would be rsyncing dist/build
# while the other's build had just done `fs.remove()` on resource/draw, and
# prepare_build died with `rsync ... exit status 23` on a few hundred missing
# files. That left a shard that never ran a single test.
until mkdir "$LOCK" 2>/dev/null; do sleep 2; done
trap 'rmdir "$LOCK" 2>/dev/null' EXIT
NODE_OPTIONS=--openssl-legacy-provider node tooling/js-build/build.js > "$LOG.build" 2>&1 || { echo "JS BUILD FAILED"; tail -20 "$LOG.build"; exit 1; }
rm -rf "$APP" && mkdir "$APP"
for f in dist/app/*; do b=$(basename "$f"); case $b in staging|dist|tmp|user-run) ;; *) cp -cR "$f" "$APP/" ;; esac; done

sed "s#dist/app/#$APP/#g" tooling/test/runtests.sh > "$RUNNER" && chmod +x "$RUNNER"
CI=1 "$RUNNER" "$@" > "$LOG" 2>&1 &
runner=$!

# Hand the lock on as soon as this run's own app bundle is assembled, which is
# the last thing that touches dist/build. The tests themselves -- the long part
# -- still run in parallel with another session's.
staged="$APP/staging/$APP_NAME.app/Contents/MacOS/zotero"
while kill -0 "$runner" 2>/dev/null && [ ! -e "$staged" ]; do sleep 1; done
rmdir "$LOCK" 2>/dev/null; trap - EXIT

wait "$runner"; status=$?
rm -rf "$APP" "$RUNNER"
echo "log: $LOG"
grep -n "tests passed\|❌\|Invalid test\|Missing chrome or resource URL: resource://zotero-unit" "$LOG" | head -40
ls dist/app/staging >/dev/null && echo "staging intact"
# runtests.sh exits non-zero when the run did not succeed. Reporting that was
# missing: this script used to end on `ls`, so a shard that crashed before the
# first test -- or failed outright -- still exited 0 and read as a pass.
if [ $status -ne 0 ]; then
	echo "FAILED (exit $status)"
else
	echo "PASSED"
fi
exit $status
