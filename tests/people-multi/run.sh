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
export SB_MULTI_URL="http://127.0.0.1:${SB_PORT:-38285}"
export SB_SCREENSHOTS="${SB_SCREENSHOTS:-$work/screenshots}"
mkdir -p "$SB_SPACE" "$SB_SCREENSHOTS"
cp -R "$repo/Library" "$SB_SPACE/"
mkdir -p "$SB_SPACE/Databases/team/Records"
cat > "$SB_SPACE/index.md" <<'INDEX'
# Atlas Lab

${"Roster size " .. tostring(#system.listAccounts())}
INDEX
cat > "$SB_SPACE/Databases/team.md" <<'HUB'
---
tags: [notion-db]
dbTag: notion-db/team
dbAudit: {createdBy: true, createdAt: true, updatedBy: true, updatedAt: true}
dbColumns:
- {key: col_owner, label: Owner, kind: person}
- {key: col_team, label: Collaborators, kind: person, multiple: true}
- {key: col_lane, label: Stage, kind: select, options: [Planned, Active, Complete]}
dbViews:
- {id: people, name: Project team, kind: table, visible: [col_owner, col_team, col_lane]}
- {id: mine, name: Assigned to me, kind: table, filters: [{key: col_team, op: me}], visible: [col_owner, col_team, col_lane]}
- {id: history, name: Edit history, kind: table, visible: [notionCreatedBy, notionCreatedAt, notionUpdatedBy, notionUpdatedAt]}
---
# Atlas Lab • Project team

${notionDB.page("Databases/team","notion-db/team","table")}
HUB
for name in Orchid Lantern Indigo; do
  case "$name" in
    Orchid) owner=atlas-admin; team=atlas-admin; stage=Active;;
    Lantern) owner=atlas-editor; team='atlas-editor, atlas-admin'; stage=Planned;;
    Indigo) owner=atlas-editor; team='atlas-editor, atlas-viewer'; stage=Complete;;
  esac
  cat > "$SB_SPACE/Databases/team/Records/$name.md" <<RECORD
---
tags: [notion-db/team]
displayName: $name
col_owner: $owner
col_team: [$team]
col_lane: $stage
notionCreatedBy: atlas-admin
notionCreatedAt: "2026-12-11T09:12:00Z"
notionUpdatedBy: atlas-admin
notionUpdatedAt: "2026-12-12T10:00:00Z"
---
Fictional project: $name.
RECORD
done
"$SB_BIN" setup --admin "atlas-admin:$ACL_SYNTHETIC_PASSWORD" --space "Atlas Lab" --space-folder "$SB_SPACE" "$work/data"
SB_UPDATE_CHECK=0 "$SB_BIN" --hostname 127.0.0.1 --port "${SB_PORT:-38285}" "$work/data" > "$work/server.log" 2>&1 &
pid=$!
for attempt in {1..75}; do
  if curl -fsS -o /dev/null "$SB_MULTI_URL" 2>/dev/null; then break; fi
  if ! kill -0 "$pid" 2>/dev/null; then echo 'Test server exited early' >&2; exit 1; fi
  sleep .2
done
node "$here/people.cjs"
