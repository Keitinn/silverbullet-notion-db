#!/usr/bin/env bash
set -euo pipefail
base="$(cd "$(dirname "$0")/../.." && pwd)"
: "${SB_BINARY:?Set SB_BINARY to an Edge SilverBullet executable}"
: "${PLAYWRIGHT_MODULE:?Set PLAYWRIGHT_MODULE to Playwright module path}"
port="${SB_TEST_PORT:-37584}"
s="$(mktemp -d)"
trap '[[ ! ${pid:-} ]] || kill "$pid" 2>/dev/null || true; [[ ! ${read_pid:-} ]] || kill "$read_pid" 2>/dev/null || true; rm -rf "$s"' EXIT
mkdir -p "$s/space/Library/Keitinn"
cp "$base/Library/Keitinn/Notion DB.md" "$s/space/Library/Keitinn/"
{ printf '\n```space-lua\n-- boot: true\n'; cat "$base/tests/lua/edit-fixture.lua"; printf '```\n'; } >> "$s/space/Library/Keitinn/Notion DB.md"
cat > "$s/space/index.md" <<'PAGE'
# Synthetic test
${notionDB.editSmoke()}
${widgets.commandButton("Settings", "Test: settings")}
${widgets.commandButton("New record", "Test: add record")}
PAGE
mkdir -p "$s/space/Databases/test/Records"
cat > "$s/space/Databases/test.md" <<'PAGE'
---
tags: [notion-db]
dbTag: notion-db/test
dbColumns:
- key: col_example
  label: Example
  kind: select
  options: [Open, Closed]
dbTemplates:
- name: Starter
  values:
    col_example: Open
  body: "# Fiction"
---
# Test definition
PAGE
cat > "$s/space/Databases/test/Records/Fiction.md" <<'PAGE'
---
tags: [notion-db/test]
col_example: Open
keep: true
---
# Preserve me
PAGE
"$SB_BINARY" setup --admin probe:fictional-local-probe-4321 --space Probe --space-folder "$s/space" "$s/data"
SB_UPDATE_CHECK=0 "$SB_BINARY" -L 127.0.0.1 -p "$port" "$s/data" > "$s/server.log" 2>&1 &
pid=$!
export SB_URL="http://127.0.0.1:$port/" SB_SPACE="$s/space"
for i in $(seq 1 40); do curl -s -o /dev/null "$SB_URL" && break; sleep .25; done
read_port="${SB_READONLY_PORT:-$((port+1))}"
SB_UPDATE_CHECK=0 "$SB_BINARY" publish -L 127.0.0.1 -p "$read_port" "$s/space" > "$s/readonly.log" 2>&1 &
read_pid=$!
export SB_READONLY_URL="http://127.0.0.1:$read_port/"
for i in $(seq 1 40); do curl -s -o /dev/null "$SB_READONLY_URL" && break; sleep .25; done
node "$base/tests/lua/edit-smoke.cjs" || { tail -30 "$s/server.log"; exit 1; }
