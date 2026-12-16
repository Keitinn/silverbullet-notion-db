# 検証記録

## フェーズ1：拡張点の確認

SilverBullet 本体はコミット `72e7c3d72cdba8107796423bbe0518e811210a9b` を調査し、プラグのコンパイルと本体テストにも同じソースを使った。ブラウザ検証は固定版の自前ビルドではなく、別コミットの公式 Edge バイナリ `3.0.1-150-g1897d769-2026-12-15T16-00-40Z` とヘッドレス Chromium で実施した。データはすべて架空。

### 標準ウィジェット

同じ Markdown ページ上で表示を切り替え、テーブルの計算列とボードの状態別レーンを確認した。読み書き可能・読み取り専用の両方で、タブ切り替え前後のページはバイト単位で一致した。

```text
Calendar -> Table changed content; readonly calculated value 14 rendered
Table -> Board rendered Open/Done lanes
Tabs left database page byte-for-byte unchanged
```

カレンダーは月表示と週表示から架空カードの日付を変更し、Markdown 上の日付だけが変わり、コメントと本文は保持されることを確認した。後続の試行では、インデックス／描画更新の待ち合わせが不十分な状態で週表示のドラッグ検証が失敗した。安定した回帰テストには再描画の待ち合わせが必要。

```text
fixture on disk: 2026-12-15 untouched comment/body
fixture on disk: 2026-12-17 untouched comment/body
```

標準のページ改名コマンドでは、参照先の改名後に他ページのフロントマターにある Wiki リンクが更新され、本文は保持された。

```text
renamed page and exact frontmatter wikilink updated
```

### ZIP プラグの拡張点

小さい ZIP の実バイト列を、プラグの iframe から公開の `system.invokeFunction` でワーカーに渡した。読み込み前のサイズ上限と、プレビューではファイルを作らないことを確認した。読み取り専用と読み書き可能を別々のスペースで検証した。キャンセルは Playwright でファイル入力の `cancel` イベントを発行した検証で、OS のファイル選択ダイアログを手動で閉じた結果ではない。

```text
PASS Edge: 257-byte fixture rejected pre-read; no file
PASS Edge: 133 exact bytes via public panel syscall → SilverBullet worker; preview wrote no file
PASS Edge: synthetic file input cancel invalidates staged preview, no file
PASS Edge: explicit apply denied by worker in read-only mode; no file
PASS Edge: explicit apply creates expected fictional Markdown on disk
```

### 本体テスト

UTC で再実行した関連5ファイルはすべて通過した。

```text
Test Files  5 passed (5)
     Tests  83 passed (83)
```

最初の本体 `make test` は失敗した。以下は未変更の本体での出力で、完了条件を満たした結果ではない。

```text
Test Files  3 failed | 546 passed (549)
     Tests  3 failed | 6018 passed (6021)
    Errors  26 errors
make: *** [Makefile:145: test] Error 1
```

## リリース候補の検証

### 実装版の Notion ZIP 取り込み

公式 Edge 上で実装版プラグを開き、架空の CSV と Markdown を含む ZIP を選択した。プレビュー、確定、ディスク上の内容、同じ ZIP を再選択した際の既存ファイル保護まで確認した。

```text
PASS production Notion ZIP: preview wrote no database files
PASS production Notion ZIP: empty select rejected during preview; nothing written
PASS production Notion ZIP: checked CSV row and Markdown body in 6 written DB pages
PASS production Notion ZIP: replay detected existing destination and retained original bytes
```

再現コマンド: `SB_BIN=/path/to/silverbullet bash tests/import/run.sh`。Python の Playwright と Chromium が必要。既存の Chromium を使う場合は `CHROMIUM_BIN` を指定する。

### 実装版の画面と書き戻し

公式 Edge `1897d769` と Chromium で、実装版ライブラリを配置した独立の Space を操作した。5枚の実画面は [screenshots/](screenshots/) に保存した。月・週それぞれのドラッグで `col_due` だけが変わり、他のフロントマターと本文はバイト単位で一致した。ギャラリーは3枚のローカル画像が実際に読み込まれ、カードから元ページを開けた。

```text
Captured table
Captured board
Captured calendar-month
Persisted calendar move: 2026-12-15
Captured calendar-week
Persisted calendar move: 2026-12-17
Captured gallery
Creation form wrote a new database and schema; both loaded after page reload
```

再現コマンド: `SB_BIN=/path/to/silverbullet bash tests/acceptance/run.sh`。Node.js の Playwright と Chromium が必要。コマンドパレットからの作成を検証した別のフォームテストも通過した。

```text
PASS: no-Lua creation, Unicode schema, self relation, first record, and Calendar → Table tabs.
```

再現コマンド: `SB_BIN=/path/to/silverbullet bash tests/lua/run-form.sh`。製品のブラウザ検証は表示・書き戻しの一連のシナリオ1件、フォーム1件、取り込み1件（上記4チェック）が通過。別途、取り込みプランナーの `npm test` は6件すべて通過、失敗0件。いずれも本体全体の `make test` の成功を意味しない。

### 本体全体の再検証

固定コミット `72e7c3d` の未変更ソースで、`TZ=UTC VITEST_MAX_WORKERS=2 make test` を再実行した。Vitest で停止したため、このコマンド内の Rust テストは未実行。

```text
Test Files  1 failed | 548 passed (549)
     Tests  1 failed | 6020 passed (6021)
client/codemirror/widgets/block_directive.test.ts > nothing to move past at the edges, past frontmatter, or nested
Error: no block directive
make: *** [Makefile:145: test] Error 1
```

このため、本体全体のテストが全件成功するという完了条件は未達。ブラウザテストおよび画面撮影で使用したのは公式 Edge `1897d769` であり、固定コミットの実行版ではない。本体の修正・フォークはしていない。

## フェーズA：未変更の本体テストの根拠

本体の Git checkout を [`72e7c3d72cdba8107796423bbe0518e811210a9b`](https://github.com/silverbulletmd/silverbullet/commit/72e7c3d72cdba8107796423bbe0518e811210a9b) に固定。公式ソースアーカイブの検証値は SHA-256 `c97894d17b67d091a5cec6f6747fc941dc4941e2feca7944650539b0126afe7f`。依存を準備したテスト用展開先と同コミットの Git checkout を比較し、`git tracked paths: 2512, missing/different: 0` を確認した。拡張を配置・読み込みせず、Node.js 24.24.0 で以下を実行した。

```sh
# 作業場所は本体ソース、拡張のリポジトリではない
TZ=UTC VITEST_MAX_WORKERS=2 CARGO_BUILD_JOBS=4 CARGO_PROFILE_DEV_DEBUG=0 timeout 540 make test
TZ=UTC node node_modules/vitest/vitest.mjs run --maxWorkers=2 \
  client/codemirror/widgets/block_directive.test.ts -t 'nothing to move past'
```

前回の全体実行は終了コード 2（上記「本体全体の再検証」参照）。同日の単独再実行は終了コード 1 で、同じテストの別アサーションで停止した。

```text
FAIL  client/codemirror/widgets/block_directive.test.ts > Move up / Move down > nothing to move past at the edges, past frontmatter, or nested
AssertionError: expected false to be true // Object.is equality
❯ client/codemirror/widgets/block_directive.test.ts:97:48
Test Files  1 failed (1)
     Tests  1 failed | 8 skipped (9)
```

今回の単独再実行は計16回とも終了コード 0 だった。

```text
Test Files  1 passed (1)
     Tests  1 passed | 8 skipped (9)
```

以上は「拡張なしでも失敗した」根拠であり、本家 CI の失敗や本体コード上の根本原因は確認していない。再現は恒常的でない。今回の本体全体と Rust テストは未実行。

### 公式安定版 3.0.1

[公式 3.0.1 リリース](https://github.com/silverbulletmd/silverbullet/releases/tag/3.0.1) の Linux サーバー ZIP は GitHub Releases の値と SHA-256 が一致した（`daf4455383dbb90176c0abc7d70095b15dc88e71cf411cd29f0bcc56a7f08f14`）。実行結果: `silverbullet 3.0.1-0-g1a4e3ad6-2026-11-26T10-51-36Z`、Chromium 158.0.8127.0。

| 機能 | 安定版 3.0.1 での結果 |
| --- | --- |
| 表（および標準表内のリレーション表示・ロールアップ） | 「Edge版が必要です」。表の操作は提供せず、切替前後のファイルが一致。 |
| ボード | 「Edge版が必要です」。切替前後のファイルが一致。 |
| カレンダー（月／週・ドラッグ） | 「Edge版が必要です」。切替前後のファイルが一致。 |
| ギャラリー | 旧形式サンプルの3件とローカル画像3枚を表示。移行不要。 |
| Notion ZIP 取り込み | プレビュー、途中失敗からの巻き戻し、確定、再取り込み時の衝突防止を実ブラウザで確認。 |
| DB 作成フォーム | データのみの定義と表示ページを保存。再読込後に空のギャラリーを表示。 |

```text
PASS 3.0.1 Gallery: all three legacy records and local cover elements rendered
PASS 3.0.1 Table: Edge版が必要です; complete Space snapshot unchanged
PASS 3.0.1 Board: Edge版が必要です; complete Space snapshot unchanged
PASS 3.0.1 Calendar: Edge版が必要です; complete Space snapshot unchanged
PASS 3.0.1 Create: injected second-write failure left the full Space unchanged
PASS 3.0.1 Create: data-only hub and view pages saved; empty gallery loads after reload
PASS 3.0.1 Create: lost acknowledgement listed the retained hub; no other files changed
```

再現は `SB_BIN=/path/to/silverbullet-3.0.1 bash tests/stable/run.sh`。Node.js の Playwright と Chromium を用意する。未対応の表示を切り替える前後の Space 内全ファイルをパスと SHA-256 で比較する。


設計変更前の複数ページ作成に対し、最初のハブがサーバーのディスクに書かれたことを確認後、2つ目の書込みに失敗を注入した。安定版はローカルのロールバックを経てもサーバーのファイルが15秒以上残った（`AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal`、余分なファイル `Databases/stable-check.md`）。この実測をもとに、同期ありの場合はファイル単位の同期を照合前と削除後に待つようにした。

### 公式 Edge での複数表示と既存 DB

```text
Captured table
Captured board
Captured calendar-month
Persisted calendar move: 2026-12-15
Captured calendar-week
Persisted calendar move: 2026-12-17
Captured gallery
PASS: data-only database loaded after reload and created a tagged record; no generated Library file
PASS: injected second DB page write removed the first server file and preserved the existing record
PASS: reload discovered hub data without generated Library code.
PASS: no-Lua creation, Unicode schema, self relation, first record, and Calendar → Table tabs.
```


### ZIP と Lua の追加自動テスト

`npm --prefix importer test`:

```text
ℹ tests 16
ℹ pass 16
ℹ fail 0
```

`texlua tests/lua/phase-a.lua`:

```text
PASS Phase A Lua: create compensation, retained paths, collisions, read-only, stable guards, hub discovery and direct legacy read
```

`tests/import/run.sh` は公式安定版 3.0.1 と公式 Edge の両方で実行した。安定版でファイル単位同期を追加する前は、削除成功の表示後もサーバーにファイルが残った（`AssertionError: ['Databases/Notion Import/Pages/1-notes.md']`）。同期を追加した後の各実行の結果:

```text
PASS production Notion ZIP: preview wrote no database files
PASS production Notion ZIP: empty select rejected during preview; nothing written
PASS production Notion ZIP: injected second-write failure rolled back the first file
PASS production Notion ZIP: data-only database definition; no generated Library files
PASS production Notion ZIP: checked CSV row and Markdown body in 6 written DB pages
PASS production Notion ZIP: replay detected existing destination and retained original bytes
```

## フェーズB：保存ビュー・列編集・数式・テンプレート

公式Edgeバイナリ `1897d769` とヘッドレスChromiumを使用。すべて架空データで、新しい依存関係の追加なし。本体の全体テストはフェーズAの結果を参照（フェーズBでは再実行していない）。公式安定版3.0.1でフェーズAの互換性テストも再実行した。

実行コマンド: `npm --prefix importer test`、`texlua tests/lua/run-formula.lua`、`texlua tests/lua/saved-views.test.lua`、`bash tests/acceptance/run.sh`、`bash tests/acceptance/run-saved.sh`、`bash tests/lua/run-form.sh`、`bash tests/lua/run-edit.sh`、`bash tests/import/run.sh`、`bash tests/phase-b/run.sh`、`QA_READ_ONLY=1 bash tests/phase-b/run.sh`。ブラウザテストの環境変数は各スクリプトを参照。

```text
ℹ tests 16
ℹ pass 16
ℹ fail 0
PASS formula and status: 33 equality checks plus cycle, ambiguous, unknown, and invalid status checks
PASS saved views: typed AND, stable sort, empty or bad values, name/ID collision, calendar/board validation, read-only no writes
PASS: reload discovered hub data without generated Library code.
PASS: no-Lua creation, Unicode schema, self relation, first record, and Calendar → Table tabs.
PASS: column edit planning, defaults, conflicts, conversion counts and false checkbox.
PASS: real template picker creates a record with defaults and body; duplicate preserves original.
PASS: confirmed option rename preserves body; type conversion previews, cancels, and confirms with original-value backups.
PASS: read-only space rejects edit entry point and keeps record bytes.
Captured table
Captured board
Captured calendar-month
Persisted calendar move: 2026-12-15
Captured calendar-week
Persisted calendar move: 2026-12-17
Captured gallery
PASS: data-only database loaded after reload and created a tagged record; no generated Library file
PASS: injected second DB page write removed the first server file and preserved the existing record
PASS production Notion ZIP: preview wrote no database files
PASS production Notion ZIP: empty select rejected during preview; nothing written
PASS production Notion ZIP: injected second-write failure rolled back the first file
PASS production Notion ZIP: data-only database definition; no generated Library files
PASS production Notion ZIP: checked CSV row and Markdown body in 6 written DB pages
PASS production Notion ZIP: replay detected existing destination and retained original bytes
PASS Phase A Lua: create compensation, retained paths, collisions, read-only, stable guards, hub discovery and direct legacy read
PASS saved views: add, collision, duplicate, reorder, reload, typed filter, no body rewrite
PASS Phase B: displayed-column setting hides unselected fields in the table
PASS Phase B: status Board groups by options from all three status groups
PASS Phase B: typed number/text AND filters survive successful rename and reload; hub body unchanged
PASS Phase B: checkbox Board exposes both lanes; alternate Calendar date column persisted
PASS Phase B: deleting a view requires confirmation and preserves record bytes
PASS Phase B: read-only space renders and switches views, mutation actions absent, hub unchanged
```

最初のブラウザ回帰実行は `Calendar move was not persisted: 2026-12-15` で失敗。ドラッグの開始点を本体が許可するタイトルリンクへ移し、週表示の移動元を保存済みの日付で限定し、コマンドパレットは入力フォーカスに依存しないクリックに変更した。再実行では月・週の両方でフロントマターの日付だけが書き変わり、既存サンプルは移行なしで表示された。

安定版での再実行（`bash tests/stable/run.sh`）:

```text
PASS 3.0.1 Gallery: all three legacy records and local cover elements rendered
PASS 3.0.1 Table: Edge版が必要です; complete Space snapshot unchanged
PASS 3.0.1 Board: Edge版が必要です; complete Space snapshot unchanged
PASS 3.0.1 Calendar: Edge版が必要です; complete Space snapshot unchanged
PASS 3.0.1 Create: injected second-write failure left the full Space unchanged
PASS 3.0.1 Create: data-only hub and view pages saved; empty gallery loads after reload
PASS 3.0.1 Create: lost acknowledgement listed the retained hub; no other files changed
```

## フェーズC：テーブル、表紙、作成フォームと2テーマ

### 成功

公式 Edge `1897d769` と Chromium を使用。ローカルの一時 Space に架空のサンプルをコピーし、通常モードと読み取り専用モードを別々に起動した。テーブルは幅800pxのウィンドウで本文内に収まること、横スクロールしても見出し・データ行ともに先頭列の位置が変わらないことを確認した。表とボードでは表示名あり・なしのリレーションを検証した。

外部画像は予約ドメインへの通信を Playwright で捕捉し、架空の画像またはエラーを返した。クリック前の要求は0件、クリック後は対象の画像だけを要求し、リファラーを送らなかった。閲覧前後で Space の全ファイルの内容を比較した。実在の外部画像サイトへは接続していない。

```sh
# SB_BIN に公式 Edge の実行ファイル、必要に応じて CHROMIUM と PLAYWRIGHT_MODULE を設定
bash tests/acceptance/run-phase-c.sh
SB_PHASE_C=readonly bash tests/acceptance/run-phase-c.sh
SB_PHASE_C=screenshots SB_SCREENSHOTS=./captures bash tests/acceptance/run-phase-c.sh
```

通常 / 読み取り専用 / 画面撮影の順に実行し、各終了コードは0。月表示は月末の切れを防ぐため幅1440×高さ1440、それ以外は1440×1040で撮影した。[画面例](../README.md#画面例)の10枚はすべて実際のUI。

```text
PASS: a formula cell error leaves a neighboring calculation readable
PASS: readable relation labels, local table scrolling, sticky header, no wrapping
PASS: board relation fields use displayName and filename fallback
PASS: opt-in remote requests omitted referrer; invalid and failed images safe; source unchanged
PASS: empty relation target rejected before any file was written
PASS: type-specific form, verified target DB selection, rollup relation, and collision protection

PASS: a formula cell error leaves a neighboring calculation readable
PASS: readable relation labels, local table scrolling, sticky header, no wrapping
PASS: board relation fields use displayName and filename fallback
PASS: opt-in remote requests omitted referrer; invalid and failed images safe; source unchanged
PASS: read-only visuals and click-to-load preserve source and cannot add records

Captured light-table
Captured light-board
Captured light-calendar-month
Captured light-calendar-week
Captured light-gallery
Captured dark-table
Captured dark-board
Captured dark-calendar-month
Captured dark-calendar-week
Captured dark-gallery
```

### 回帰テスト

フェーズBのテストを同じライブラリで再実行した。公式安定版 3.0.1 では `tests/stable/run.sh` を使用。既存のサンプルDBは変換せず、空の別 Space にコピーして利用した。追加のパッケージ依存、本体の変更はない。

```text
ℹ tests 16
ℹ pass 16
ℹ fail 0
PASS Phase A Lua: create compensation, retained paths, collisions, read-only, stable guards, hub discovery and direct legacy read
PASS formula and status: 33 equality checks plus cycle, ambiguous, unknown, and invalid status checks
PASS saved views: typed AND, stable sort, empty or bad values, name/ID collision, calendar/board validation, read-only no writes
PASS: column edit planning, defaults, conflicts, conversion counts and false checkbox.
PASS: real template picker creates a record with defaults and body; duplicate preserves original.
PASS: confirmed option rename preserves body; type conversion previews, cancels, and confirms with original-value backups.
PASS: read-only space rejects edit entry point and keeps record bytes.
PASS saved views: add, collision, duplicate, reorder, reload, typed filter, no body rewrite
Captured table
Captured board
Captured calendar-month
Persisted calendar move: 2026-12-15
Captured calendar-week
Persisted calendar move: 2026-12-17
Captured gallery
PASS: data-only database loaded after reload and created a tagged record; no generated Library file
PASS: injected second DB page write removed the first server file and preserved the existing record
PASS: reload discovered hub data without generated Library code.
PASS: no-Lua creation, Unicode schema, self relation, first record, and Calendar → Table tabs.
PASS production Notion ZIP: preview wrote no database files
PASS production Notion ZIP: empty select rejected during preview; nothing written
PASS production Notion ZIP: injected second-write failure rolled back the first file
PASS production Notion ZIP: data-only database definition; no generated Library files
PASS production Notion ZIP: checked CSV row and Markdown body in 6 written DB pages
PASS production Notion ZIP: replay detected existing destination and retained original bytes
PASS Phase B: displayed-column setting hides unselected fields in the table
PASS Phase B: typed number/text AND filters survive successful rename and reload; hub body unchanged
PASS Phase B: status Board groups by options from all three status groups
PASS Phase B: checkbox Board exposes both lanes; alternate Calendar date column persisted
PASS Phase B: deleting a view requires confirmation and preserves record bytes
PASS Phase B: read-only space renders and switches views, mutation actions absent, hub unchanged
PASS 3.0.1 Gallery: all three legacy records and local cover elements rendered
PASS 3.0.1 Table: Edge版が必要です; complete Space snapshot unchanged
PASS 3.0.1 Board: Edge版が必要です; complete Space snapshot unchanged
PASS 3.0.1 Calendar: Edge版が必要です; complete Space snapshot unchanged
PASS 3.0.1 Create: injected second-write failure left the full Space unchanged
PASS 3.0.1 Create: data-only hub and view pages saved; empty gallery loads after reload
PASS 3.0.1 Create: lost acknowledgement listed the retained hub; no other files changed
```

### 途中の失敗・未実行

- 初期試行では索引の準備待ち、再描画で外れたドラッグ対象と、画像のキャッシュを考慮できていなかった。索引の件数と座標の安定を待つよう改め、失敗させる画像には別のURLを使った。日付を変更するドラッグと Markdown の内容比較は維持した。
- `tests/lua/run-edit.sh` の最初の再チェックは `browserType.launch: Executable doesn't exist` でブラウザを起動できなかった。このスクリプトは `CHROMIUM_BINARY` を参照するため、既存の Chromium をその変数で指定して再実行し、上記4行の列・テンプレート関連の成功を確認した。
- フェーズCで本体の全体 `make test`、Rust単独テスト、Library Manager 経由の導入は再実行していない。上記のテストでは `Library/` への手動配置を使った。

## 複数人対応A：旧生成ページの移行

`texlua tests/migration/boundary.lua`（終了コード0）:

```text
PASS migration: read-only, empty, duplicate, missing or unequal schemas, extra content and unknown files fail closed
PASS migration: cancel, permission change, concurrent edits, retained paths and exact deletion
```

`SB_BIN=/path/to/silverbullet bash tests/migration/run.sh` を公式 Edge `1897d769` と安定版 3.0.1 で個別に実行。いずれも終了コード0。サンプルに旧生成ファイルがないことを確認してから、テスト用のSpaceにだけ旧サンプル2件、フォーム形式1件、ZIP形式1件を置いた。確認を取り消した後に全ファイルを比較し、確定した後も旧生成ページ以外はすべて書き換わっていないことを確認した。

```text
PASS migration: four legacy pages listed; Cancel preserved the entire Space
PASS migration: confirmation removed only generated files; hub, records and other bytes unchanged
PASS migration: legacy gallery and records still open after reload
```

権限喪失・確認後の競合・削除失敗はLuaテストで模擬した。同期の最終照合と削除の間に別端末から書き込む状況は未検証。

## 複数人対応 A：本体の block_directive.test.ts 再現条件

前回と同じ[本体 72e7c3d](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/client/codemirror/widgets/block_directive.test.ts#L93-L102) を使用。拡張は読み込まず、テスト用の展開先と Git の追跡ファイルをバイト比較して `2512 0`（2512件、不一致0件）を再確認した。Linux、Node.js 24.24.0、Vitest 4.1.11。調査は10分以内で終了。

**結論：時差を変えるだけでは再現しなかった。同じ論理CPUを6個のテストプロセスで取り合うと、どちらのタイムゾーンでも同じアサーションが失敗した。** 同じファイル、テスト名、CPU、並列上限で、各テストを順に始めるか同時に始めるかだけを変えた結果：

| TZ | 1プロセスずつ直列 | 6プロセス同時 |
| --- | --- | --- |
| UTC | 6成功・0失敗 | 0成功・6失敗 |
| Asia/Tokyo | 6成功・0失敗 | 0成功・6失敗 |

再現手順（Linux の本体ソースルートで依存を準備した後、Bash で実行。CPU 0 が利用できない場合は、利用可能な論理CPUを1つ選ぶ）。各プロセス自体は `--maxWorkers=1`。並列試行では親シェルの終了コードではなく各プロセスの `exit=` を集計した。

```bash
for tz in UTC Asia/Tokyo; do
  TZ=$tz taskset -c 0 bash -c 'for n in {1..6}; do node node_modules/vitest/vitest.mjs run --maxWorkers=1 client/codemirror/widgets/block_directive.test.ts -t "nothing to move past"; echo exit=$?; done'
  TZ=$tz taskset -c 0 bash -c 'for n in {1..6}; do (node node_modules/vitest/vitest.mjs run --maxWorkers=1 client/codemirror/widgets/block_directive.test.ts -t "nothing to move past"; echo exit=$?) & done; wait'
done
```

直列での実出力（抜粋）：

```text
Test Files  1 passed (1)
     Tests  1 passed | 8 skipped (9)
exit=0
```

同時実行の実出力（抜粋）：

```text
FAIL  client/codemirror/widgets/block_directive.test.ts > Move up / Move down > nothing to move past at the edges, past frontmatter, or nested
AssertionError: expected false to be true // Object.is equality
❯ client/codemirror/widgets/block_directive.test.ts:97:48
Test Files  1 failed (1)
     Tests  1 failed | 8 skipped (9)
exit=1
```

その他の比較：CPU固定なしで `client/codemirror/widgets/{block_directive,block_menu,directive_actions,directive_at}.test.ts` の4ファイルを、各TZと `--maxWorkers=1`・`4` の各組み合わせで3回ずつ実行。全12回が `Tests  26 passed (26)`。さらに上記に `directive_menu`、`inline_markdown_widget`、`lua_directive`、`widget_markdown` の4ファイルを足し、CPU 0 に固定して各TZ・上限1/4/8で各1回実行。UTCの3回と日本時間の上限1は `Tests  41 passed (41)`。日本時間の上限4は別の `block_menu.test.ts:122:54`、上限8は `block_directive.test.ts:38:64` で、それぞれ `Tests  1 failed | 40 passed (41)`。この2件は上表の97行の失敗とは別に数えた。

**区別・未実行：** 97行は前回の単独失敗と同じで、本体全体実行時の99行（`Error: no block directive`）そのものは今回は再現していない。CodeMirrorの初期解析には時間制限があり、負荷による影響と整合するが、原因を特定したわけではない。最初の読み取り専用環境ではVitestが一時領域を作れず `Tests  no tests` で止まり、この試行は上記に含めていない。今回は条件比較に絞り、全体の `make test` と Rust テストは未実行。本体ソースの修正や上流への投稿はしていない。

## 複数人対応A：ビュー操作と表

公式Edge `1897d769` とヘッドレス Chromium で `bash tests/acceptance/run-saved.sh`、`bash tests/phase-b/run.sh`（通常と `QA_READ_ONLY=1`）、`bash tests/acceptance/run-phase-c.sh`（通常と `SB_PHASE_C=readonly`）を実行。最終実行はすべて終了コード0。影はスクロール要素上の背景2層の指定を検証し、長いURLは実際に表示幅を超え、全文が保持されることも検証した。出力抜粋：

```text
PASS view actions: compact tabs, keyboard navigation, escape restores focus, keyboard selection
PASS saved views: add, collision, duplicate, reorder, reload, typed filter, no body rewrite
PASS Phase B: read-only space renders and switches views, mutation actions absent, hub unchanged
PASS: table overflow shadow, path and URL tooltips, clipped URL preserves full text
PASS: read-only visuals and click-to-load preserve source and cannot add records
```

テスト修正中は補助関数と引数の名前衝突（`TypeError: action is not a function`）、索引更新でメニュー要素が再描画された場合の `locator.click: Timeout 12000ms exceeded.` があった。補助関数を改名し、クリック前にメニューが消えた場合は開き直すようにした。安定版3.0.1の `bash tests/stable/run.sh` では、並列実行時に故意の失敗後に `Databases/stable-check.md` が残り、単独再試行では `page.waitForURL: Timeout 30000ms exceeded.`。同じテストの次の単独実行は7項目すべて成功（終了コード0）。安定版のタイミング依存の原因は未特定で、判定条件や削除処理は変更していない。

<a id="multi-b"></a>

## 複数人対応 B：ロール・同時編集・ローカルOIDC

### 3つのブラウザコンテキスト（成功）

Node.js 24、Playwright、Chromium と公式 Edge `1897d769` を使用。テスト用の非公開スペースに架空の管理者を初期セットアップで作成し、`/.dashboard` の **Users → Create user** で編集者と閲覧者を作成。**Spaces → Atlas Lab の設定 → Access** で権限を保存し、リロード後に3者の設定を再確認した。管理者・編集者・閲覧者はそれぞれ独立したブラウザコンテキストでログインした。画面、閲覧者の通常のファイルAPI、保存先の Markdown を照合した。

```sh
SB_BIN=/path/to/silverbullet PLAYWRIGHT_MODULE=/path/to/node_modules/playwright \
  CHROMIUM=/path/to/chromium SB_SCREENSHOTS=/path/to/test-shots \
  bash tests/multi-user/run.sh
```

終了コード 0。以下は標準出力（競合マーカーの順序は変動し得る）。

```text
Setup complete: admin "atlas-admin" created
Space "Atlas Lab" created at "/"
PASS dashboard membership: admin read/write
PASS dashboard membership: editor read/write
PASS dashboard membership: viewer read-only
PASS viewer: no cell editors, drag handles, DB creation, view/column controls or ZIP import; editor commands present
PASS viewer: API PUT HTTP 403, no file created
Captured viewer in light and dark
PASS live sync: editor budget 143 visible to admin and viewer without reload
PASS concurrent different columns: Budget=175, Estimate=25 on disk and in third browser; Markdown body preserved
Captured concurrent in light and dark
OBSERVED concurrent same column: 190 vs 201; ["<<<<<<< SB","col_budget: 190","||||||| SB BASE","col_budget: 175","=======","col_budget: 201",">>>>>>> SB"]
OBSERVED native conflict markers; viewer table contains record: false
```

`examples/space` のコピーに比較用の数値列 Estimate を加え、同じ Orchid Atlas のセルを2人がそれぞれ開き、入力欄の値を照合してから Enter を並列送信した。1回目は管理者が Budget、編集者が Estimate を変更し、3人目の画面と元の Markdown で両方の変更を確認した。2回目は両画面で同じ初期値175を確認後、同じ列に190と201を設定した。これらの値と元の値175が本体の競合マーカーに残り、この時点でそのレコードは閲覧者の表に出なかった。これはファイルの消失ではない。該当ページを開き、双方の値を確認して競合を解決する必要がある。保存の順序や通信状況により、常にマーカーが出る保証はない。

### OIDC（成功）

[手順書のテスト](multi-user-setup.md#4-google-を使わずにテストする)を公式 Edge と安定版 3.0.1 のそれぞれで実施。本体を変更せず、ループバック上のテスト発行者を管理画面から有効化した。実行時にキーを生成する `oidc-provider` をテストだけで利用し、[ライセンス](../THIRD_PARTY_NOTICES.txt)を記録した。

```text
PASS OIDC: Dashboard saved, tested and enabled the loopback issuer
PASS OIDC: a provisioned SSO member opened the private space
PASS OIDC: unprovisioned identity denied; private space HTTP 401
```

### 失敗と再試行・未実行

- 初期版では閲覧者のコマンド一覧に `Notion DB: Import ZIP` が出た。読み書き可能な場合だけ表示し、パネルを開く際にも判定するように変更した。変更後の `npm --prefix importer test` は `tests 16`、`pass 16`、`fail 0`。既存の `tests/import/run.sh` で通常取り込みを再検証し、`PASS production Notion ZIP: injected second-write failure rolled back the first file` ほか6項目を確認した。
- 初回の管理画面やパレットのセレクターと OIDC 設定画面の操作待ちがタイムアウトした。実画面に合わせて対象と待機を修正。再描画で入力欄が外れることもあったため、両者の状態を確認し、同一列の試行前に両者を再読込した。閲覧者への反映は再読み込みなしで検証した。
- 本物の Google アカウント・Google Cloud・Google 固有のドメイン設定、外部 HTTPS・Caddy、実サーバーへのデプロイ、バックアップ復元、アップデートは未実行。本体全体の `make test`、Rust、Library Manager もこのフェーズでは実行していない。

### 拡張の回帰テスト（成功）

同じ製品ファイルで以下を実行した。各スクリプトの終了コードは 0。Edge が対象だが、`tests/stable` は 3.0.1、`tests/import` は Edge と 3.0.1 の両方で実行した。

- `npm --prefix importer test`、`texlua tests/lua/{phase-a,run-formula,saved-views.test}.lua`（Lua は各ファイルを個別実行）
- `bash tests/acceptance/run.sh`、`bash tests/acceptance/run-saved.sh`、`bash tests/acceptance/run-phase-c.sh`（通常と `SB_PHASE_C=readonly`）
- `bash tests/lua/run-form.sh`、`bash tests/lua/run-edit.sh`、`bash tests/phase-b/run.sh`（通常と `QA_READ_ONLY=1`）
- `texlua tests/migration/boundary.lua`、`bash tests/migration/run.sh`、`bash tests/import/run.sh`、`bash tests/stable/run.sh`

出力抜粋：

```text
ℹ tests 16
ℹ pass 16
ℹ fail 0
PASS Phase A Lua: create compensation, retained paths, collisions, read-only, stable guards, hub discovery and direct legacy read
PASS formula and status: 33 equality checks plus cycle, ambiguous, unknown, and invalid status checks
PASS saved views: typed AND, stable sort, empty or bad values, name/ID collision, calendar/board validation, read-only no writes
PASS migration: read-only, empty, duplicate, missing or unequal schemas, extra content and unknown files fail closed
PASS: data-only database loaded after reload and created a tagged record; no generated Library file
PASS view actions: compact tabs, keyboard navigation, escape restores focus, keyboard selection
PASS: a formula cell error leaves a neighboring calculation readable
PASS: read-only visuals and click-to-load preserve source and cannot add records
PASS Phase B: displayed-column setting hides unselected fields in the table
PASS Phase B: read-only space renders and switches views, mutation actions absent, hub unchanged
PASS: reload discovered hub data without generated Library code.
PASS: column edit planning, defaults, conflicts, conversion counts and false checkbox.
PASS migration: four legacy pages listed; Cancel preserved the entire Space
PASS production Notion ZIP: preview wrote no database files
PASS 3.0.1 Gallery: all three legacy records and local cover elements rendered
```

<a id="multi-c"></a>
## 複数人対応 C：人物・自動列・設定の共有

### 取得可否と画面テスト（成功）

公開 Space Lua の [system.getProfile / system.listAccounts](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/docs/Reference/API/system.md) をログインしたページの式として実行し、Space のアカウント数と、本人の名前と一覧の `me` の一致を確認。公式 Edge `1897d769` と 3.0.1 で同じ結果だった。人物機能を実装し、Edge で拡張の UI と実ファイルを確認した。全テストは使い捨ての Space と架空データのみ。以下はそれぞれ終了コード 0。

```bash
# SB_BIN は公式 Edge。環境に応じて PLAYWRIGHT_MODULE、CHROMIUM を指定。
texlua tests/people/unit.lua
bash tests/people/run.sh
SB_SCREENSHOTS=./captures bash tests/people-multi/run.sh
PROBE_ONLY=1 SB_BIN=/path/to/silverbullet-3.0.1 bash tests/people/run.sh
```

出力抜粋：

```text
PASS people: empty, duplicate, stale and anonymous accounts, safe filtering, audit bindings and disabled fields
PASS public Space Lua system.listAccounts() / system.getProfile(): one space account, own username matches me
PASS: unknown owner, cancel, user selection, untouched unknown teammate and UTC editor metadata
PASS: newly-created record has four automatic fields; cell update preserves creator and creation time
PASS: current-account filter selects exact matching member, not blank person cells
PASS: toggling an audit column preserves existing record bytes
PASS: opted-in board action updates the existing stage and editor timestamp
PASS: opted-in calendar action updates the date and editor timestamp, preserving Markdown
PASS: bulk option rename stamps only changed rows
PASS: selecting 自分を含む stores a viewer-relative filter without a username
PASS: creating a multi-person column via the UI does not rewrite existing records
PASS people: viewer sees account names, no email addresses or editing controls
PASS people: cancel kept exact bytes, confirmed single and multi assignment stamped only the editor and change time
Captured people in light and dark
Captured audit in light and dark
PASS people: shared Assigned to me view resolves to different records per signed-in user
PASS people: deleting the synthetic viewer removed the picker option; both cells kept original bytes and show 不明なユーザー
PASS public Space Lua system.listAccounts() / system.getProfile(): one space account, own username matches me
```

3人用の画像では作成日時・作成者を含む架空の初期値を用意し、編集者が実際に人物を変更した後に更新欄とレコードの内容を確認して撮影。管理画面で閲覧者アカウントを削除し、再読み込み後に候補から消えていること、単数・複数欄が「不明なユーザー」になること、元の Markdown が変わっていないことを確認した。別に、拡張による新規レコード作成時の4欄の自動設定も検証した。

### 共有設定・個人設定と競合

`texlua tests/multi-user/conflict.lua` と、上記の利用権限テストと同じ公式 Edge 環境で `SB_CONFLICT=1 bash tests/multi-user/run.sh` を実行。いずれも終了コード 0。管理者、編集者、閲覧者は架空の別アカウントで、Playwright のブラウザコンテキストも別々。

```text
PASS conflict: no write permission, stale disk, dirty editor, missing definition and failed sync rejected; device scope separated
PASS conflict: a local tab, width and collapsed lane survive reload; other browser and shared page unchanged
PASS conflict: concurrent view rename rejected; administrator change appears for editor and viewer
PASS conflict: stale column dialog rejected before any write
PASS conflict: stale template dialog rejected; server bytes preserved
PASS conflict: stale audit setting refused; previous automatic fields retained
PASS conflict: both audited cells survive overlapping edits; latest editor recorded
PASS conflict: stale same-cell audit edit rejected; first update and other columns preserved
```

管理者と編集者が両方とも入力画面を開いた後に、一方の変更がサーバーに保存されてから他方で確定した。別の列では Budget 171 と Estimate 28 を保持し、同じ列では先に保存した Budget 172 を残し、後から確定した 173 は競合を通知して中止。更新者名は最終成功者のままである。これは更新者の自動記録がオンの拡張専用セル編集の結果。標準セルのほぼ同時の書込みに対する本体の挙動は、複数人対応 B の結果と区別する。

初回の同じ列のテストは、先の変更が画面上の索引に反映される前に次の編集を始め、`Error: locator.waitFor: Timeout 25000ms exceeded.` で停止した。両者が同じ変更済みの値を表示したことを確認してから個別の入力画面を開くように改めた。照合と書込みの間にさらに変更が到着する場合の原子性や、オフラインでの同期完了は検証していない。

### 既存テストの再実行（成功）

上記「複数人対応 B」の回帰テスト一式（importer、Lua、acceptance、phase-b、migration、import、stable）と `bash tests/multi-user/run.sh`、`npm --prefix tests/multi-user/oidc test` を C の製品ファイルで再実行。最終実行はすべて終了コード 0。ZIP 取り込みは 3.0.1 と Edge、安定版互換テストは 3.0.1、ダッシュボードと OIDC は Edge で実施。既存のサンプル DB は変換なしで利用できた。出力抜粋：

```text
ℹ tests 16
ℹ pass 16
ℹ fail 0
PASS Phase A Lua: create compensation, retained paths, collisions, read-only, stable guards, hub discovery and direct legacy read
PASS formula and status: 33 equality checks plus cycle, ambiguous, unknown, and invalid status checks
PASS saved views: typed AND, stable sort, empty or bad values, name/ID collision, calendar/board validation, read-only no writes
PASS migration: cancel, permission change, concurrent edits, retained paths and exact deletion
PASS: injected second DB page write removed the first server file and preserved the existing record
PASS saved views: add, collision, duplicate, reorder, reload, typed filter, no body rewrite
PASS: type-specific form, verified target DB selection, rollup relation, and collision protection
PASS: read-only visuals and click-to-load preserve source and cannot add records
PASS: no-Lua creation, Unicode schema, self relation, first record, and Calendar → Table tabs.
PASS: read-only space rejects edit entry point and keeps record bytes.
PASS Phase B: deleting a view requires confirmation and preserves record bytes
PASS Phase B: read-only space renders and switches views, mutation actions absent, hub unchanged
PASS migration: legacy gallery and records still open after reload
PASS production Notion ZIP: replay detected existing destination and retained original bytes
PASS 3.0.1 Create: lost acknowledgement listed the retained hub; no other files changed
PASS viewer: no cell editors, drag handles, DB creation, view/column controls or ZIP import; editor commands present
PASS viewer: API PUT HTTP 403, no file created
PASS live sync: editor budget 143 visible to admin and viewer without reload
PASS concurrent different columns: Budget=175, Estimate=25 on disk and in third browser; Markdown body preserved
OBSERVED concurrent same column: 190 vs 201; ["<<<<<<< SB","col_budget: 190","||||||| SB BASE","col_budget: 175","=======","col_budget: 201",">>>>>>> SB"]
OBSERVED native conflict markers; viewer table contains record: false
PASS OIDC: Dashboard saved, tested and enabled the loopback issuer
PASS OIDC: a provisioned SSO member opened the private space
PASS OIDC: unprovisioned identity denied; private space HTTP 401
```

### 開発中の失敗・再試行

- 初回の人物テストではステージ名が背景とダイアログ内に重複し `locator.click: Timeout 12000ms exceeded.`。選択先を開いたダイアログに限定。その後 `Error: Missing record update: Orchid /col_lane: Active/` が出た。自動列の設定変更で開いている定義ページの表示が古いまま残っていたため、編集画面と保存内容を一致させてから再検証した。タブ切替後の再描画でメニューが閉じた場合も、描画内容を確認してからメニューを開き直すようにした。
- 初回の削除検証は `locator.click: Timeout 25000ms exceeded.`。管理画面の対象 Account タブを明示的に開いて再実行した。
- 既存 `tests/acceptance/run.sh` の初回は `Error: ENOENT: no such file or directory, open`（Sample record.md）。レコード名がダイアログの表示前に別の入力欄へ入っていたため、テストの入力先をタイトルのプロンプトに限定した。
- 既存 `tests/migration/run.sh` の初回は `Error: ENOENT: no such file or directory, stat`（旧生成ファイル）。削除処理中に一覧取得とファイル読み取りが重なった。削除の完了待ちだけをファイル名の確認にし、完了後は従来どおり全ファイル名と全バイトを比較している。

### 未実行と制限

- C で本体 `make test` は再実行していない（複数人対応 A の記録を参照）。3.0.1 上で Edge 専用の表・ボード・カレンダーの人物操作は行っていない。3.0.1 での今回の公開 API 検証は取得可否の確認。
- 実 Google、実デプロイ、実データでの検証はしていない。アカウント一覧は本体がキャッシュするため、削除反映は再読み込み後に確認した。直接の Markdown 編集には自動列の追記をしない。

<a id="i18n"></a>

## 日本語・英語の切り替え

### 再現手順

Node.js 24、TeX Lua、Python 3（標準ライブラリ）、Playwright と Chromium を使用する。[辞書の生成と ZIP プラグのビルド](../importer/README.md#build-and-check)を済ませ、リポジトリのルートで実行する。ブラウザテストは毎回一時ディレクトリに架空の Space を作り、配布用の `Library/` を読み込む。

```sh
node i18n/generate.mjs --check
texlua tests/lua/i18n.lua
npm --prefix importer test
cmp importer/dist/notion-db-import.plug.js Library/Keitinn/notion-db-import.plug.js

export PLAYWRIGHT_MODULE=/path/to/node_modules/playwright
export CHROMIUM=/path/to/chromium
SB_BIN=/path/to/ja/silverbullet SB_SCREENSHOTS=./captures/ja-fork node tests/i18n/browser.cjs
UPSTREAM=1 SB_BIN=/path/to/edge/silverbullet SB_SCREENSHOTS=./captures/edge node tests/i18n/browser.cjs
```

### 成功した検証

辞書の同期検査と `cmp` は出力なしで終了コード 0。配布用 JS の SHA-256 は `dd549d4f22e4709d101c0cc2cbf1586b6ca753cbda87694ecf0701c3445c2f9d`。以下はビルド、Lua、ZIP プラグのテスト出力の抜粋。

```text
Done building plugs in 77ms
PASS locale: explicit ja/en, host language switch, navigator, headless legacy, importer, literal interpolation
PASS boundaries: virtual tabs only, read-only controls, literal names, filter values and operator, people
ℹ tests 21
ℹ pass 21
ℹ fail 0
ℹ skipped 0
```

Chromium 158.0.8127.0 で、Space の指定とは逆の言語をブラウザに設定した。公式 Edge（`1897d769`）と日本語化フォークの両方で、英語名でのコマンド検索、各ビュー・設定・作成画面・ZIP プレビューを確認。その後、両言語で同じ ZIP を取り込み、生成された Markdown 6 ファイルのパスと各バイト列が一致した。同じ条件でビューを作成した後の `dbViews` は YAML として読み戻して比較した。定義ページ全体のバイト一致を要求する検査ではない。

```text
PASS en: tabs, menu, settings, all views, English command search, create form, ZIP preview; no Markdown writes
PASS en: saved name Delete and literal Table preserved, kind=table, op=contains
PASS ja: tabs, menu, settings, all views, English command search, create form, ZIP preview; no Markdown writes
PASS ja: saved name Delete and literal Table preserved, kind=table, op=contains
PASS same saved view data and byte-identical imported files in both languages
```

日本語化フォークでは、未設定時に右下のボタンで日本語 → 英語 → 日本語と切り替え、切り替え前後の Markdown をバイト単位で比較した。[画面例](../README.md#日本語と英語)には、言語を明示指定して撮影した画像を各 11 枚掲載。ZIP パネルの高さは変更前と同じ 150 px だったため、上部と下部のボタンを分けて撮影した。

```text
PASS auto: ja → en → ja including Japanese ZIP panel; every existing Markdown file unchanged
```

### 既存テストの回帰確認

既存の検証 25 項目（Lua 6、Edge のブラウザ検証 15、3.0.1 の検証 4）は再試行を含めて終了コード 0。上の言語別テストと ZIP の単体テストはこの件数に含めていない。旧 DB の表示、読み取り専用、同時編集、人物・自動列、移行、ZIP、ローカル OIDC を含む。出力の抜粋：

```text
PASS: no-Lua creation, Unicode schema, self relation, first record, and Calendar → Table tabs.
PASS Phase B: typed number/text AND filters survive successful rename and reload; hub body unchanged
PASS production Notion ZIP: injected second-write failure rolled back the first file
PASS production Notion ZIP: replay detected existing destination and retained original bytes
PASS people: shared Assigned to me view resolves to different records per signed-in user
PASS conflict: stale same-cell audit edit rejected; first update and other columns preserved
PASS 3.0.1 Gallery: all three legacy records and local cover elements rendered
PASS 3.0.1 Table: Edge版が必要です; complete Space snapshot unchanged
```

### 再試行と対象外

- 開発中に `tests/multi-user/conflict.lua:21: assertion failed!` が発生した。修正後、既存テストを変更せず再実行し、`PASS conflict: no write permission, stale disk, dirty editor, missing definition and failed sync rejected; device scope separated` を確認した。
- 初回の ZIP 取り込み検査では、テストが新規 Markdown を 3 ファイルと想定し、`Error: Timed out waiting for: async()=>Object.keys(await diff()).length===3` になった。実際の出力に合わせて期待数を 6 に直し、件数だけでなく日本語・英語間の内容も比較した。
- カレンダーの「今日」「週」などの操作は翻訳する。本体ウィジェットの月・曜日見出しは英語のまま。ブラウザのファイル選択や本体共通のボタンは拡張の翻訳対象外。今回の言語別の全画面比較は Edge 系の検証であり、安定版 3.0.1 での全画面比較ではない。

<a id="large-zip"></a>
## 2 GB 級 ZIP のローカル変換

Linux のクラウド環境、Node.js 24.24.0。架空の Markdown・CSV・PNG のみを使い、個人の ZIP・アカウント・実 Space は使っていない。ベースは日英対応版 `848cbd59`。

### 通常テスト

`cd importer && npm test` は既存 21 件と追加 8 件。ブラウザ計画と CLI のバイト一致、分割間のリンク、入力構造・件数・サイズの境界、失敗時の片付けと再実行、既存出力の拒否を含む。TypeScript の `--strict --noEmit`（CLI・共有プランナー・CLI テスト）および `node i18n/generate.mjs --check` も終了コード 0。

```text
ℹ tests 29
ℹ pass 29
ℹ fail 0
```

### 実サイズの取り込み

実ファイル **2,000,000,000 バイト**（10 進 GB、ZIP_STORED）。内訳は PNG 317 件、Markdown 2 件、CSV 2 件。画像には再現可能な同じ画素データを使い、末尾の画像に PNG 補助チャンクを加えてサイズを調整した。スキップ対象の巨大ファイルでサイズを稼いでいない。出力画像のバイト数・SHA-256 別の個数、型、DB 間の参照、本文との ID 照合、画像リンク、実行用記法の無効化を検証した。出力 329 件にレポートは含まない。Python の単調時計と `resource.getrusage(RUSAGE_CHILDREN).ru_maxrss` による変換単体の計測値は次のとおり。検証値は保証値ではない。

```text
CLI measurement: exit=0 elapsed=11.664s maxRSS=150908 KiB
PASS 317 assets match SHA-256 (1,999,957,033 bytes), 2 records,
     typed values, verified relation, ID-linked Markdown, and inert source content.
```

CLI の出力抜粋：

```text
"zipBytes": 2000000000,
"entries": 321,
"records": 2,
"files": 329,
"warnings": 0,
"importedImages": 317,
"skippedImages": 0,
"unsupportedFiles": 0
```

CRC エラーと中断も別途確認した。いずれも新規出力先は残らず、既存の出力を保持した。

```text
PASS final stack late corrupt Markdown CRC: stage absent; earlier output SHA-256 unchanged; stderr: "Invalid signature"
PASS final stack SIGINT after ≥32 MB streamed: exit=130; stage absent, source and previous output retained
```

再現する場合は Python 3.11 以上と 4 GB 超の空きが必要。リポジトリ直下から実行し、動作確認後は生成した架空データを含む作業フォルダを自分で片付ける。大容量テストは通常の CI には含めない。

```sh
npm ci --prefix importer --ignore-scripts --no-audit --no-fund
work="$(mktemp -d ./large-zip-qa.XXXXXXXX)"
python3 tests/import/large_zip.py generate "$work/fixture.zip"
node importer/large-zip.ts "$work/fixture.zip" --out "$work/review" --rules "$work/fixture.rules.json"
python3 tests/import/large_zip.py verify "$work/fixture.zip" "$work/review"
```

### SilverBullet での確認・範囲外

再ビルドした配布プラグを使い、Edge と Chromium で従来の `tests/import/run.sh` 6 項目と日英切り替えのシナリオを確認した。また、294 バイトの別の ZIP を CLI でレコード 1 件・Markdown 6 件に変換し、空の検証用 Space に移して、表に `Orchid Atlas` と数値 `42` が表示されることを確認した。出力抜粋：

```text
PASS production Notion ZIP: preview wrote no database files
PASS production Notion ZIP: injected second-write failure rolled back the first file
PASS production Notion ZIP: replay detected existing destination and retained original bytes
PASS same saved view data and byte-identical imported files in both languages
PASS Edge opened staged CLI database and rendered indexed title and numeric CSV data
```

2 GB 全体の Space への同期や索引作成、4 GiB 上限での実測、macOS 実機、実データは未検証。2 GB は画像中心の平坦な ZIP で、分割 ZIP と DEFLATE は小規模テストで検証した。PDF・動画などは取り込まない。[使用方法と制限](large-zip.md)
