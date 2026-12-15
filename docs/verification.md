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
