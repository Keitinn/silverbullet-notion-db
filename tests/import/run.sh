#!/usr/bin/env bash
set -euo pipefail
: "${SB_BIN:?Set SB_BIN to the executable for SilverBullet Edge}"
repo="$(cd "$(dirname "$0")/../.." && pwd)"
space_root="$(mktemp -d)"
pid=""
cleanup() {
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  rm -rf -- "$space_root"
}
trap cleanup EXIT
export SB_IMPORT_SPACE="$space_root/space"
export SB_IMPORT_USER=synthetic-import
export SB_IMPORT_PASSWORD=local-fixture-only-42
export SB_IMPORT_URL="http://127.0.0.1:${SB_PORT:-37459}"
mkdir -p "$SB_IMPORT_SPACE"
cp -R "$repo/Library" "$SB_IMPORT_SPACE/"
"$SB_BIN" setup --admin "$SB_IMPORT_USER:$SB_IMPORT_PASSWORD" --space "Synthetic import" --space-folder "$SB_IMPORT_SPACE" "$space_root/data"
SB_UPDATE_CHECK=0 "$SB_BIN" --hostname 127.0.0.1 --port "${SB_PORT:-37459}" "$space_root/data" > "$space_root/server.log" 2>&1 &
pid=$!
for attempt in {1..75}; do
  if curl -sS -o /dev/null "$SB_IMPORT_URL" 2>/dev/null; then break; fi
  if ! kill -0 "$pid" 2>/dev/null; then cat "$space_root/server.log" >&2; exit 1; fi
  sleep .2
done
"${PYTHON:-python3}" "$repo/tests/import/zip_e2e.py"
