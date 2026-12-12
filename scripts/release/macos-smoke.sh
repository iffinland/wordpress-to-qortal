#!/usr/bin/env bash
# Starts the packaged macOS app the way a user gets it: copied out of the DMG,
# and extracted from the ZIP. Checks the signature that Apple Silicon requires
# and that the app makes one real request from its window.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
work="$(mktemp -d)"
mount="$work/dmg"
trap 'hdiutil detach "$mount" -quiet 2>/dev/null || true; rm -rf "$work"' EXIT
app='Qortal Migration Studio.app'

check() { # name, folder with the app
  local bundle="$2/$app" home="$work/home-$1" log="$work/$1.log"
  codesign --verify --deep --strict --verbose=1 "$bundle"
  codesign -dv "$bundle" 2>&1 | grep -E '^(Identifier|Signature|CodeDirectory)'
  [ "$(lipo -archs "$bundle/Contents/MacOS/Qortal Migration Studio")" = arm64 ]
  mkdir -p "$home"
  QMS_SMOKE_TEST=1 QMS_FILES_ROOT="$home/files" "$bundle/Contents/MacOS/Qortal Migration Studio" --qms-smoke-test --user-data-dir="$home/profile" >"$log" 2>&1 || { cat "$log"; echo "QMS_MAC_SMOKE_FAILED $1"; exit 1; }
  grep -q 'QMS_SMOKE_OK' "$log" || { cat "$log"; echo "QMS_MAC_SMOKE_FAILED $1"; exit 1; }
  echo "$1: $(grep 'QMS_SMOKE_OK' "$log")"
}

dmg=(desktop/release/*-mac-arm64.dmg); zip=(desktop/release/*-mac-arm64.zip)
[ ${#dmg[@]} = 1 ] && [ ${#zip[@]} = 1 ]
mkdir -p "$mount" "$work/installed" "$work/zip"
hdiutil attach "${dmg[0]}" -nobrowse -readonly -mountpoint "$mount" -quiet
[ -L "$mount/Applications" ]
ditto "$mount/$app" "$work/installed/$app"
check dmg "$work/installed"
ditto -x -k "${zip[0]}" "$work/zip"
check zip "$work/zip"
# Information only: an app without an Apple certificate is always refused here,
# which is why the user has to allow it once.
spctl --assess --type execute --verbose "$work/installed/$app" 2>&1 || true
echo "QMS_MAC_SMOKE_PASSED"
