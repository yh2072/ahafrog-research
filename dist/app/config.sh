DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

# Version of Gecko to build with
GECKO_VERSION_MAC="140.12.0esr"
GECKO_VERSION_LINUX="140.12.0esr"
GECKO_VERSION_WIN="140.12.0esr"
RUST_VERSION=1.86.0

# URL prefix for custom builds of Firefox components
custom_components_url="https://download.zotero.org/dev/firefox-components/"
custom_components_hash_mac=""
custom_components_hash_win_x64="de075a96b3fba226382d9625ff0ad755b1baa41fff1c3307cc4c9d0d98720c87"
custom_components_hash_win_arm64="105d20e38a03eed6e86e4eba54ae5907f904c4688ed6832950842152bc22153a"
custom_components_hash_win32="69ec0b87ae48143b6985fa2ba33d8ceff851bd9a92587fa609a38e817d895bbe"

# Display / bundle folder name (e.g. AhaFrog-Research.app). Use Title-Case + hyphen for humans.
# Machine ids (exe, chrome, npm package name) stay lowercase kebab/legacy — do not mirror this string.
APP_NAME="AhaFrog-Research"
APP_ID="research\@ahafrog.com"

# Studio (features/produce/studio): whether a build ships the design workspace.
# 0 leaves it out, and the app reports Studio as unavailable rather than
# half-present.
STUDIO=1

# The Node runtime vendored beside the Studio daemon. It is shipped rather than
# taken from the user's PATH because the daemon loads native modules compiled
# against one ABI -- a mismatch does not fail at startup, it starts and then
# crashes. findNode() in features/produce/studio/bridge/daemon.js looks for
# <studio>/node/<platform>-<arch>/node.
#
# Mac builds are universal, so Studio needs both runtimes to work on every Mac
# the app itself runs on. Dropping x64 halves this part of the payload (115 MB)
# and leaves Intel Macs without Studio.
NODE_VERSION="24.18.0"
STUDIO_NODE_ARCHS="arm64 x64"
# From https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt
NODE_SHA256_darwin_arm64="4477b9f78efb77744cf5eb57a0e9594dba66466b38b4e93fa9f35cb907a095a6"
NODE_SHA256_darwin_x64="4a3b6bc81542154430825128d9a279e8b364e8d90581544e506ef7579fd1ab6f"

# better-sqlite3 loads its native module from one fixed path
# (build/Release/better_sqlite3.node), unlike node-pty, which keeps a directory
# per architecture. A universal app therefore needs a universal binary there,
# which stage_studio builds with lipo from upstream's two prebuilds. It does not
# reuse the copy pnpm installs: that one is compiled on the developer's machine
# against whichever node they had, and the runtime the app ships is Node
# $NODE_VERSION -- an ABI mismatch starts and then crashes.
BETTER_SQLITE3_VERSION="12.10.0"
# Node's NODE_MODULE_VERSION for the runtime above; `node -p process.versions.modules`
BETTER_SQLITE3_NODE_ABI="137"
BETTER_SQLITE3_SHA256_darwin_arm64="b140983c8befcef30532ea615aa106c770f2f95cd20994d31ca593c0b4e85423"
BETTER_SQLITE3_SHA256_darwin_x64="a02f8e9c2024f2bd4386e58671524fcf722c5187b549f46a955d8e9c3b22f733"

# Coding (features/experiment/coding): whether a build ships the coding
# workbench. It runs on Studio's Node above -- every native module its server
# loads is N-API -- so it needs STUDIO=1 too. 0 leaves it out, and the Coding
# tab asks for a source checkout instead (dist/app/scripts/stage_coding).
CODING=1

# rg for the workbench's search. The shell's @vscode/ripgrep (1.15.x) puts it
# in bin/rg at install time, for the installing machine only; stage_coding
# welds the other architecture in from the same upstream release, which
# publishes no checksums of its own -- these are the files as first fetched.
# The arm64 one is byte-identical to what npm installed.
RIPGREP_PREBUILT_VERSION="v13.0.0-10"
RIPGREP_PREBUILT_SHA256_aarch64="de44338ca53677968bdd7403ddc1cf9c735e708f7b63e3b34367f9411010a7db"
RIPGREP_PREBUILT_SHA256_x86_64="3b501c05ff9b1d24ae8897dd1c6b5bf842fd12a6f7114264407ac42bc222b25b"

# Whether to sign builds
SIGN=0

# OS X Developer ID certificate information
DEVELOPER_ID=F0F1FE48DB909B263AC51C8215374D87FDC12121
# Keychain and keychain password, if not building via the GUI
KEYCHAIN=""
KEYCHAIN_PASSWORD=""
NOTARIZATION_BUNDLE_ID=""
NOTARIZATION_USER=""
NOTARIZATION_TEAM_ID=""
NOTARIZATION_PASSWORD=""

# Paths for Windows installer build
NSIS_DIR='C:\Program Files (x86)\NSIS\'

SIGNTOOL_DELAY=5

# Directory for unpacked binaries
# AHAFROG_STAGE_DIR / AHAFROG_DIST_DIR let a cross-build (e.g. Windows from a Mac) write
# somewhere else, since build.sh wipes both and staging/ holds the everyday Mac app.
STAGE_DIR="${AHAFROG_STAGE_DIR:-$DIR/staging}"
# Directory for packed binaries
DIST_DIR="${AHAFROG_DIST_DIR:-$DIR/dist}"

SOURCE_REPO_URL="https://github.com/zotero/zotero"
S3_BUCKET="zotero-download"
S3_CI_ZIP_PATH="ci/client"
S3_DIST_PATH="client"

DEPLOY_HOST="deploy.zotero"
DEPLOY_PATH="www/www-production/public/download/client"

BUILD_PLATFORMS=""
NUM_INCREMENTALS=6

if [ "`uname`" = "Darwin" ]; then
	shopt -s expand_aliases
	# Homebrew's sevenzip installs the binary as 7zz
	if ! command -v 7z > /dev/null && command -v 7zz > /dev/null; then
		7z() { 7zz "$@"; }
	fi
fi

if [ "`uname -o 2> /dev/null`" = "Cygwin" ]; then
	export WIN_NATIVE=1
else
	export WIN_NATIVE=0
fi

# Make utilities (mar/mbsdiff) available in the path
PATH="$DIR/xulrunner/bin:$PATH"

if [ -f "$DIR/config-custom.sh" ]; then
	. "$DIR/config-custom.sh"
fi

unset DIR
