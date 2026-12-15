---
displayName: Fictional Studio Projects
tags: [notion-db]
dbTag: notion-db/fictional-studio
dbColumns: [{"key": "col_status", "label": "Status", "kind": "select", "options": ["Planned", "In progress", "Done"]}, {"key": "col_due", "label": "Due", "kind": "date"}, {"key": "col_budget", "label": "Budget", "kind": "number"}, {"key": "col_cover", "label": "Cover", "kind": "text"}, {"key": "col_client", "label": "Studio", "kind": "relation", "target": "notion-db/fictional-clients"}, {"key": "col_client_count", "label": "Studio count", "kind": "count", "relation": "col_client"}, {"key": "col_client_total", "label": "Studio points", "kind": "sum", "relation": "col_client", "field": "col_points"}, {"key": "col_client_latest", "label": "Studio date", "kind": "latest", "relation": "col_client", "field": "col_date"}]
dbCover: col_cover
---

${notionDB.page("Databases/fictional-studio", "notion-db/fictional-studio", "table")}
