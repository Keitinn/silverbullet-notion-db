#!/usr/bin/env bash
set -euo pipefail
: "${SB_BIN:?Set SB_BIN to the executable for the SilverBullet Edge version to test}"
here="$(cd "$(dirname "$0")" && pwd)"
repo="${QA_REPO:-$(cd "$here/../.." && pwd)}"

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
export SB_ACCEPTANCE_URL="http://127.0.0.1:${SB_PORT:-37647}"
mkdir -p "$SB_SPACE"
cp -R "$repo/Library" "$SB_SPACE/"
cp -R "$repo/examples/space/." "$SB_SPACE/"
python3 - "$SB_SPACE" <<'PYQA'
import pathlib,sys
root=pathlib.Path(sys.argv[1]) / 'Databases'
hub=root / 'fictional-studio.md'
text=hub.read_text()
tail='}]\ndbCover:'
assert tail in text
text=text.replace(tail,'}, {"key":"col_checked","label":"QA check","kind":"check"}, {"key":"col_alt","label":"QA date","kind":"date"}, {"key":"col_progress","label":"QA progress","kind":"status","groups":{"notStarted":["Waiting"],"inProgress":["Making"],"complete":["Shipped"]}}]\ndbCover:',1)
hub.write_text(text)
record=root / 'fictional-studio/Records/Orchid Atlas.md'
text=record.read_text()
record.write_text(text.replace('col_status:','col_checked: true\ncol_progress: Making\ncol_alt: "2026-12-20"\ncol_status:',1))
PYQA
if [[ ${QA_READ_ONLY:-0} == 1 ]]; then
  SB_UPDATE_CHECK=0 "$SB_BIN" publish --hostname 127.0.0.1 --port "${SB_PORT:-37647}" "$SB_SPACE" > "$space_root/server.log" 2>&1 &
else
  "$SB_BIN" setup --admin "$SB_ACCEPTANCE_USER:$SB_ACCEPTANCE_PASSWORD" --space "Synthetic acceptance" --space-folder "$SB_SPACE" "$space_root/data"
  SB_UPDATE_CHECK=0 "$SB_BIN" --hostname 127.0.0.1 --port "${SB_PORT:-37647}" "$space_root/data" > "$space_root/server.log" 2>&1 &
fi
pid=$!
ready=0
for attempt in {1..75}; do
  if curl -fsS -o /dev/null "$SB_ACCEPTANCE_URL" 2>/dev/null; then ready=1; break; fi
  if ! kill -0 "$pid" 2>/dev/null; then cat "$space_root/server.log" >&2; exit 1; fi
  sleep .2
done
if [[ "$ready" != 1 ]]; then cat "$space_root/server.log" >&2; exit 1; fi
node "$here/boundary.cjs" || { cat "$space_root/server.log" >&2; exit 1; }
