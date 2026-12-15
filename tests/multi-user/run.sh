#!/usr/bin/env bash
set -euo pipefail
: "${SB_BIN:?Set SB_BIN to the SilverBullet Edge binary}"
here="$(cd "$(dirname "$0")" && pwd)"
repo="${QA_REPO:-$(cd "$here/../.." && pwd)}"
work="$(mktemp -d)"
pid=""
cleanup() {
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
export SB_SPACE="$work/space"
export ACL_SYNTHETIC_PASSWORD="$(node -p 'require("node:crypto").randomBytes(20).toString("hex")')"
export SB_MULTI_URL="http://127.0.0.1:${SB_PORT:-38173}"
export SB_SCREENSHOTS="${SB_SCREENSHOTS:-$work/screenshots}"
mkdir -p "$SB_SPACE" "$SB_SCREENSHOTS"
cp -R "$repo/Library" "$SB_SPACE/"
cp -R "$repo/examples/space/." "$SB_SPACE/"
python3 - "$SB_SPACE" <<'PYSEED'
import json,sys,pathlib,os
root=pathlib.Path(sys.argv[1])/'Databases'
p=root/'fictional-studio.md'
lines=p.read_text().splitlines(keepends=True)
i=next(i for i,v in enumerate(lines) if v.startswith('dbColumns: '))
cols=json.loads(lines[i][11:])
cols.insert(3,{"label":"Estimate","key":"col_estimate","kind":"number"})
lines[i]='dbColumns: '+json.dumps(cols)+'\n'
if os.environ.get('SB_CONFLICT')=='1':
    lines.insert(i,'dbAudit: {updatedBy: true, updatedAt: true}\n')
p.write_text(''.join(lines))
p=root/'fictional-studio/Records/Orchid Atlas.md'
p.write_text(p.read_text().replace('col_budget: 120', 'col_budget: 120\ncol_estimate: 12'))
PYSEED
cat >> "$SB_SPACE/index.md" <<'READY'

${"Synthetic indexed rows: " .. tostring(#query[[from p = index.pages("notion-db/fictional-studio")]])}
READY
"$SB_BIN" setup --admin "atlas-admin:$ACL_SYNTHETIC_PASSWORD" --space "Atlas Lab" --space-folder "$SB_SPACE" "$work/data"
SB_UPDATE_CHECK=0 "$SB_BIN" --hostname 127.0.0.1 --port "${SB_PORT:-38173}" "$work/data" > "$work/server.log" 2>&1 &
pid=$!
for attempt in {1..75}; do
  if curl -fsS -o /dev/null "$SB_MULTI_URL" 2>/dev/null; then break; fi
  if ! kill -0 "$pid" 2>/dev/null; then echo 'Test server exited early' >&2; exit 1; fi
  sleep .2
done
node "$here/roles.cjs"
