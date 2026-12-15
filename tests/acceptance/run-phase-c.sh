#!/usr/bin/env bash
set -euo pipefail
: "${SB_BIN:?Set SB_BIN to the executable for the SilverBullet Edge version to test}"
repo="$(cd "$(dirname "$0")/../.." && pwd)"
output="${SB_SCREENSHOTS:-$repo/tests/acceptance/screenshots}"
export SB_PHASE_C="${SB_PHASE_C:-test}"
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
cat >> "$SB_SPACE/index.md" <<'READY'

${"Synthetic indexed rows: " .. tostring(#query[[from p = index.pages("notion-db/fictional-studio")]])}
READY
if [[ "$SB_PHASE_C" != screenshots ]]; then
  printf '\n%s\n' '${widgets.commandButton("Open database setup", "Notion DB: Create database")}' >> "$SB_SPACE/index.md"
  # Exercise mixed computed columns without changing the shipped legacy sample.
  sed -i '/^dbColumns:/s|]$|, {"key":"col_example_formula","label":"Double budget","kind":"formula","expression":"[col_budget] * 2"}, {"key":"col_example_error","label":"Example error","kind":"formula","expression":"1 / 0"}]|' "$SB_SPACE/Databases/fictional-studio.md"
  sed -i 's/displayName: Juniper Studio/displayName: Juniper Display Name/' "$SB_SPACE/Databases/fictional-clients/Records/Juniper Studio.md"
  sed -i '/^displayName:/d' "$SB_SPACE/Databases/fictional-clients/Records/Pebble Studio.md"
  sed -i 's|col_cover: assets/orchid.png|col_cover: https://fictional-cover.example/cover.png|' "$SB_SPACE/Databases/fictional-studio/Records/Orchid Atlas.md"
  sed -i 's|col_cover: assets/lantern.png|col_cover: "javascript:alert(1)"|' "$SB_SPACE/Databases/fictional-studio/Records/Paper Lantern.md"
  cat > "$SB_SPACE/Databases/fictional-studio/Records/Broken Cover.md" <<'RECORD'
---
tags: [notion-db/fictional-studio]
displayName: Broken Cover
col_cover: https://fictional-cover.example/missing.png
---
Synthetic image cannot load.
RECORD
fi
if [[ "$SB_PHASE_C" == readonly ]]; then
  SB_UPDATE_CHECK=0 "$SB_BIN" publish --hostname 127.0.0.1 --port "${SB_PORT:-37447}" "$SB_SPACE" > "$space_root/server.log" 2>&1 &
else
"$SB_BIN" setup --admin "$SB_ACCEPTANCE_USER:$SB_ACCEPTANCE_PASSWORD" --space "Synthetic acceptance" --space-folder "$SB_SPACE" "$space_root/data"
SB_UPDATE_CHECK=0 "$SB_BIN" --hostname 127.0.0.1 --port "${SB_PORT:-37447}" "$space_root/data" > "$space_root/server.log" 2>&1 &
fi
pid=$!
ready=0
for attempt in {1..75}; do
  if curl -fsS -o /dev/null "$SB_ACCEPTANCE_URL" 2>/dev/null; then ready=1; break; fi
  if ! kill -0 "$pid" 2>/dev/null; then cat "$space_root/server.log" >&2; exit 1; fi
  sleep .2
done
if [[ "$ready" != 1 ]]; then cat "$space_root/server.log" >&2; exit 1; fi
node "$repo/tests/acceptance/phase-c.cjs" || { cat "$space_root/server.log" >&2; exit 1; }
