# Notion Markdown & CSV import plug

Run **Notion DB: Import ZIP**, select a Notion Markdown & CSV archive, review the inferred column types, and inspect the destination list and warnings. Refresh the preview after any changes. Nothing is written until **Import these files**. Open the new database page after import. It stores the schema as frontmatter data.

ZIP input stays in the local SilverBullet browser/worker. Applying writes to the chosen SilverBullet space, which may sync to its host. Archive pages and allowlisted images are kept separately, and CSV records use the library's normal database layout. Neither archive contents nor generated code are written under `Library/`. Imported Markdown is normalized so SilverBullet doesn't run expressions and remote images aren't automatically fetched. The importer never fetches Notion URLs or remote attachments.

- The archive limit is 16 MiB (8 MiB per file, 48 MiB uncompressed, 1,800 entries). Nested ZIP, symlinks, unsafe names and destination collisions are rejected.
- CSV missing a reliable Notion page ID isn't matched to Markdown by title. Such Markdown remains in a separate page and the preview warns. Relationship conversion needs a Notion URL with a unique ID of an exported record plus one identifiable destination database, or original values are preserved. A single-reference column retains additional values separately.
- Unknown types, formulas, saved views, and rollup definitions can't be inferred reliably; date-times stay text unless converted by the user. The importer accepts dates in YYYY-MM-DD format and preserves an invalid selected numeric/check/date/URL field as a `_raw` field.
- There is no public atomic create-if-absent API. Collision checks run during preview, again before applying, and before each individual file write; they do not make simultaneous writes from another client atomic. Do not import concurrently into the same destinations. A write error rolls back acknowledged writes whose bytes and metadata still match, and lists any paths it cannot safely remove or verify. When client sync is enabled, rollback waits for each acknowledged path to sync before checking and after deletion. If a write lost its acknowledgement and the file may exist, it is listed, not deleted.

## Display language

Use [the Space setting](../README.md#表示言語を切り替える) to select Japanese or English. The panel resolves its language when opened. If you change the setting, close and reopen it. The **Notion DB: Import ZIP** command name and the panel frame title are fixed. The file picker follows the browser or OS. Only labels and messages change, not the CSV headers, paths, stored types, or values.

## Build and check

Use Node.js 24 and a local SilverBullet Edge checkout with its Node dependencies installed (`npm ci`). Start in this repository's root, not in the SilverBullet checkout. Edit [the shared dictionary](../i18n/messages.json), not the generated TypeScript, Lua dictionary or plug bundle.

```sh
node i18n/generate.mjs
node i18n/generate.mjs --check
cd importer
npm ci
npm test
bash build.sh /absolute/path/to/silverbullet
cp dist/notion-db-import.plug.js ../Library/Keitinn/
```

Ship the updated `Library/Keitinn/notion-db-import.plug.js` alongside `Library/Keitinn/Notion DB.md`. The build includes [the third-party notices](THIRD_PARTY_NOTICES.txt) for zip.js.
