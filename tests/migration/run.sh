#!/usr/bin/env bash
set -euo pipefail
: "${SB_BIN:?Set SB_BIN to the SilverBullet binary}"
repo="$(cd "$(dirname "$0")/../.." && pwd)"
temp="$(mktemp -d)"
pid=""
cleanup() {
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  rm -rf -- "$temp"
}
trap cleanup EXIT
export SB_SPACE="$temp/space" SB_ACCEPTANCE_USER=synthetic-migration
export SB_ACCEPTANCE_PASSWORD="$(node -p 'require("node:crypto").randomBytes(24).toString("hex")')"
export SB_ACCEPTANCE_URL="http://127.0.0.1:${SB_PORT:-37931}"
mkdir -p "$SB_SPACE"
cp -R "$repo/Library" "$SB_SPACE/"
cp -R "$repo/examples/space/." "$SB_SPACE/"
if [[ -e "$SB_SPACE/Library/Keitinn/Notion DB Generated" ]]; then echo "Legacy files in sample"; exit 1; fi
cp -R "$repo/tests/migration/fixtures" "$SB_SPACE/Library/Keitinn/Notion DB Generated"
cat >> "$SB_SPACE/index.md" <<'PAGE'

${widgets.commandButton("Migrate old test files", "Notion DB: Remove legacy generated files")}
PAGE
"$SB_BIN" setup --admin "$SB_ACCEPTANCE_USER:$SB_ACCEPTANCE_PASSWORD" --space "Synthetic migration" --space-folder "$SB_SPACE" "$temp/data"
SB_UPDATE_CHECK=0 "$SB_BIN" --hostname 127.0.0.1 --port "${SB_PORT:-37931}" "$temp/data" > "$temp/server.log" 2>&1 &
pid=$!
for attempt in {1..75}; do
  if curl -fsS -o /dev/null "$SB_ACCEPTANCE_URL" 2>/dev/null; then break; fi
  kill -0 "$pid" 2>/dev/null || exit 1
  sleep .2
done
node "$repo/tests/migration/migrate.cjs"
