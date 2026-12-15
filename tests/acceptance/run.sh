#!/usr/bin/env bash
set -euo pipefail
: "${SB_BIN:?Set SB_BIN to the executable for the SilverBullet Edge version to test}"
repo="$(cd "$(dirname "$0")/../.." && pwd)"
output="${SB_SCREENSHOTS:-$repo/tests/acceptance/screenshots}"
space_root="$(mktemp -d)"
pid=""
cleanup() {
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  rm -rf -- "$space_root"
}
trap cleanup EXIT
export SB_SPACE="$space_root/space"
export SB_ACCEPTANCE_USER=synthetic-acceptance
export SB_ACCEPTANCE_PASSWORD='local-example-only-42'
export SB_ACCEPTANCE_URL="http://127.0.0.1:${SB_PORT:-37447}"
export SB_SCREENSHOTS="$output"
mkdir -p "$SB_SPACE" "$output"
cp -R "$repo/Library" "$SB_SPACE/"
cp -R "$repo/examples/space/." "$SB_SPACE/"
cat >> "$SB_SPACE/index.md" <<'PAGE'

${widgets.commandButton("Open database setup", "Notion DB: Create database")}

${"Synthetic indexed rows: " .. tostring(#query[[from p = index.pages("notion-db/fictional-studio")]])}
PAGE
"$SB_BIN" setup --admin "$SB_ACCEPTANCE_USER:$SB_ACCEPTANCE_PASSWORD" --space "Synthetic acceptance" --space-folder "$SB_SPACE" "$space_root/data"
SB_UPDATE_CHECK=0 "$SB_BIN" --hostname 127.0.0.1 --port "${SB_PORT:-37447}" "$space_root/data" > "$space_root/server.log" 2>&1 &
pid=$!
ready=0
for attempt in {1..75}; do
  if curl -fsS -o /dev/null "$SB_ACCEPTANCE_URL" 2>/dev/null; then ready=1; break; fi
  if ! kill -0 "$pid" 2>/dev/null; then cat "$space_root/server.log" >&2; exit 1; fi
  sleep .2
done
if [[ "$ready" != 1 ]]; then cat "$space_root/server.log" >&2; exit 1; fi
node "$repo/tests/acceptance/views.cjs" || { cat "$space_root/server.log" >&2; exit 1; }
