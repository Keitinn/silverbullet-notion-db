#!/usr/bin/env bash
set -euo pipefail
: "${SB_BINARY:?Set SB_BINARY to an Edge SilverBullet executable}"
: "${PLAYWRIGHT_MODULE:?Set PLAYWRIGHT_MODULE to the installed Playwright module path}"
port="${SB_TEST_PORT:-37467}"
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
temp="$(mktemp -d)"
server_pid=""
trap 'if [[ -n "$server_pid" ]]; then kill "$server_pid" 2>/dev/null || true; fi; rm -rf -- "$temp"' EXIT
mkdir -p "$temp/space/Library/Keitinn"
cp "$repo/Library/Keitinn/Notion DB.md" "$temp/space/Library/Keitinn/"
cat > "$temp/space/index.md" <<'PAGE'
# Core smoke
${widgets.commandButton("Open database setup", "Notion DB: Create database")}
PAGE
"$SB_BINARY" setup --admin probe:fictional-local-probe-4321 --space Probe --space-folder "$temp/space" "$temp/data"
SB_UPDATE_CHECK=0 "$SB_BINARY" -L 127.0.0.1 -p "$port" "$temp/data" >"$temp/server.log" 2>&1 &
server_pid=$!
url="http://127.0.0.1:$port/"
for _ in {1..40}; do curl -s -o /dev/null "$url" && break; sleep .25; done
if ! SB_SPACE="$temp/space" SB_URL="$url" node "$repo/tests/lua/form.cjs"; then cat "$temp/server.log" >&2; exit 1; fi
