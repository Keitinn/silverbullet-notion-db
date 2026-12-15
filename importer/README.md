# Notion Markdown & CSV import plug

Run **Notion DB: Import ZIP**, select a Notion Markdown & CSV archive, review the inferred column types, and inspect the destination list and warnings. Refresh the preview after any changes. Nothing is written until **Import these files**. Reload the space after import to load the generated DB schemas.

ZIP input stays in the local SilverBullet browser/worker. Applying writes to the chosen SilverBullet space, which may sync to its host. Archive pages and allowlisted images are kept separately, and CSV records use the library's normal database layout. The only writes under `Library/` are app-generated schema registrations; archive files never populate it. Imported Markdown is normalized so SilverBullet doesn't run expressions and remote images aren't automatically fetched. The importer never fetches Notion URLs or remote attachments.

- The archive limit is 16 MiB (8 MiB per file, 48 MiB uncompressed, 1,800 entries). Nested ZIP, symlinks, unsafe names and destination collisions are rejected.
- CSV missing a reliable Notion page ID isn't matched to Markdown by title. Such Markdown remains in a separate page and the preview warns. Relationship conversion needs a Notion URL with a unique ID of an exported record plus one identifiable destination database, or original values are preserved. A single-reference column retains additional values separately.
- Unknown types, formulas, saved views, and rollup definitions can't be inferred reliably; date-times stay text unless converted by the user. The importer accepts dates in YYYY-MM-DD format and preserves an invalid selected numeric/check/date/URL field as a `_raw` field.
- There is no public atomic create-if-absent API. Collision checks run during preview and immediately before writes, but don't prevent simultaneous writes from another client. Do not import the same archive concurrently. A write error stops the import and reports how many files were already saved; there is no automatic rollback.

## Build and check

Requires Node.js 24+ and a local checkout of SilverBullet Edge at `72e7c3d72cdba8107796423bbe0518e811210a9b` whose Node dependencies were installed. Run `npm ci` and `npm test` in this directory. Then run:

```sh
bash build.sh /absolute/path/to/silverbullet
```


The compiled bundle is distributed adjacent to the Library entry file. See `THIRD_PARTY_NOTICES.txt` for zip.js licensing.
