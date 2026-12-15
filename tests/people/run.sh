#!/bin/bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
work=$(mktemp -d)
trap '[[ -z "${pid:-}" ]] || kill "$pid" 2>/dev/null || true; rm -rf -- "$work"' EXIT
export SB_SPACE="$work/space" PASSCODE="$(node -p 'require("node:crypto").randomBytes(20).toString("hex")')" URL="http://127.0.0.1:${SB_PORT:-38767}"
mkdir -p "$SB_SPACE/Databases/team/Records"
cp -r "$repo/Library" "$SB_SPACE/"
cat >"$SB_SPACE/index.md" <<'INDEX'
# Example team

${"Signed in as " .. system.getProfile().username}
${"Roster " .. tostring(#system.listAccounts())}
${"Current account " .. tostring((function() for _,a in ipairs(system.listAccounts()) do if a.me and a.username then return a.username end end end)())}

[[Databases/team]]
INDEX
cat > "$SB_SPACE/Databases/team.md" <<'PAGE'
---
tags: [notion-db]
dbTag: notion-db/team
dbAudit: {createdBy: true, createdAt: true, updatedBy: true, updatedAt: true}
dbColumns:
- {key: col_owner, label: Owner, kind: person}
- {key: col_team, label: Team, kind: person, multiple: true}
- {key: col_points, label: Points, kind: number}
- {key: col_lane, label: Stage, kind: select, options: [Planned, Active]}
- {key: col_day, label: Due, kind: date}
dbViews:
- {id: table, name: Team overview, kind: table, visible: [col_owner, col_team, col_points, notionCreatedBy, notionUpdatedBy]}
- {id: mine, name: Assigned to me, kind: table, filters: [{key: col_team, op: me}]}
- {id: history, name: History, kind: table, visible: [notionCreatedBy, notionCreatedAt, notionUpdatedBy, notionUpdatedAt]}
- {id: board, name: Board, kind: board}
- {id: cal, name: Calendar, kind: calendar}
---
# Studio team

${notionDB.page("Databases/team","notion-db/team","table")}
PAGE
cat > "$SB_SPACE/Databases/team/Records/Orchid.md" <<'PAGE'
---
tags: [notion-db/team]
displayName: Orchid
col_owner: former-member
col_team: [former-member, atlas-admin]
col_points: 12
col_lane: Planned
col_day: "2026-12-18"
---
# Original body
PAGE
"$SB_BIN" setup --admin "atlas-admin:$PASSCODE" --space "Atlas Lab" --space-folder "$SB_SPACE" "$work/data"
SB_UPDATE_CHECK=0 "$SB_BIN" --hostname 127.0.0.1 --port "${SB_PORT:-38767}" "$work/data" >"$work/server.log" 2>&1 &
pid=$!
for i in {1..80}; do curl -s -o /dev/null "$URL" && break; sleep .2; done
node "$here/people.cjs"
