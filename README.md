# SilverBullet Notion DB

SilverBullet の Markdown ページで、Notion のようなデータベースを管理するライブラリです。レコードは通常の Markdown ファイルで、拡張を外した後も本文と frontmatter を読めます。

## 対応する SilverBullet

全機能には **Edge** が必要です。3.0.1 安定版でも DB 作成とギャラリー表示ができます。詳しくは[安定版の対応表](docs/verification.md#公式安定版-301)を参照してください。調査時の基準は [72e7c3d](https://github.com/silverbulletmd/silverbullet/commit/72e7c3d72cdba8107796423bbe0518e811210a9b) です。検証に使った実行版はブラウザ検証の結果と区別して記録します。

## 導入

1. SilverBullet の Library Manager から URI を指定してインストールします。コマンドパレットの `Library: Install` でも開けます。URI は `github:Keitinn/silverbullet-notion-db/Library/Keitinn/Notion DB.md` です。配布タグがある場合は `github:Keitinn/silverbullet-notion-db@タグ名/Library/Keitinn/Notion DB.md` で版を固定できます。
2. 手動で導入する場合は、このリポジトリの `Library/` 以下を自分の Space の `Library/` に同じ相対パスで配置します。既存ファイルを上書きしないでください。
3. 全ページを再読み込みし、コマンドパレットに **Notion DB: Create database** が出ることを確認します。ZIP 取り込み用プラグも導入済みであれば **Notion DB: Import ZIP** が出ます。

## 使い方

- **DBを作成:** **Notion DB: Create database** を実行し、名前、ID、列を入力します。列キーは `col_` で始め、ID は半角英小文字、数字、ハイフンを使います。データは `Databases/<id>` の定義ページと、`notion-db/<id>` タグを持つレコードページに保存されます。
- **Table:** 型付き列を編集、並べ替え、絞り込めます。集計列は読み取り専用です。
- **Board:** 最初の選択肢列でカードを分類します。レーンの移動で元のレコードが更新されます。
- **Calendar:** 初期値は最初の日付列です。`Calendar date column` で使う日付列を選べます。月・週を切り替え、ドラッグで元レコードの日付を移動します。
- **Gallery:** レコードをカードで表示し、カードから元のページを開けます。表紙は指定したテキスト列の Space 内画像パスを使います。外部画像 URL と SVG は対象外です。
- **リレーションと集計:** 別DBに属するレコードを参照します。件数、数値の合計、最新日付を表示できます。集計値は Markdown に書き戻さず、集計の連鎖は行いません。
- **サンプル:** 実データを含まない [`examples/space/`](examples/space/) を空の検証用 Space にコピーします。先に `Library/` を導入し、再読み込み後にサンプルのトップページを開いてください。既存 Space へコピーする場合は同名ファイルを上書きしないでください。

## Notion ZIP の取り込み

1. Notion から **Markdown & CSV** 形式でエクスポートします。
2. **Notion DB: Import ZIP** を開き、ローカル ZIP を選びます。
3. 推定された型を必要に応じて変更し、プレビューを更新します。保存先、警告、衝突を確認し、問題なければ明示的に適用します。プレビューは書き込みません。適用後に再読み込みしてスキーマを読み込みます。
4. ZIP は最大 16 MiB、展開後合計 48 MiB、1ファイル 8 MiB です。計画時と適用直前に既存ファイルとの衝突を確認し、同じ出力先への再適用は止めます。複数ファイルの書き込みは一括トランザクションではありません。別の操作が同時に同じパスへ書き込む状況は避けてください。ネスト ZIP や未対応の添付は取り込みません。

同一の Notion ID が確認できる場合だけ CSV と本文を対応付けます。元のビュー設定、型定義、数式、ロールアップは Notion の書き出しに含まれないため復元しません。Notion 本体や外部画像への接続は行いません。プレビューを確認してから、小さいエクスポートで試してください。

## 画面例

公式 Edge `1897d769` で実際に開いた画面です。データはすべて架空です。

| 表示 | 実画面 |
|---|---|
| Table | [表と参照・集計](docs/screenshots/table.png) |
| Board | [選択肢別のボード](docs/screenshots/board.png) |
| Calendar | [月表示](docs/screenshots/calendar-month.png) · [週表示](docs/screenshots/calendar-week.png) |
| Gallery | [ローカル画像のカード](docs/screenshots/gallery.png) |

## 検証

隔離した Space に架空データだけを入れ、Playwright で実際のライブラリの表示を開きます。既存の Space には接続しません。

```bash
SB_BIN=/path/to/silverbullet tests/acceptance/run.sh
```

Node.js と Playwright、および Chromium が必要です。必要に応じて `PLAYWRIGHT_MODULE`、`CHROMIUM`、`SB_PORT`、`SB_SCREENSHOTS` を指定してください。Notion ZIP プランナーのテストは `importer/` で`npm ci` で依存を導入し、`npm test` を実行します。

ZIP の実ブラウザ検証には [`tests/import/run.sh`](tests/import/run.sh) を使用します（Python の Playwright が必要です）。成功・失敗・未実施の詳細は [検証記録](docs/verification.md) を参照してください。

ライセンス: [MIT](LICENSE)

### 保存ビュー、列とテンプレート

- DBのタブの横にある **Add view** で、名前と表示形式を選びます。**View settings** で絞り込み（複数指定はAND）、並び順、表示列、ボードの分類列、カレンダーの日付列を保存できます。名前の変更、複製、削除、左右への移動もできます。
- **Columns and templates** から列・選択肢・テンプレートを管理します。レコードの値に影響する変更は、件数を表示してから実行されます。
- 数式の例: `[col_budget] * 2`、`[col_name] & " (draft)"`、`if([col_done], "Done", "Open")`、`daysBetween(today(), [col_due])`。計算結果は読み取り専用です。`[col_budget]` のように列キーで参照すると、列の表示名を変更しても式はそのまま動きます。
- テンプレートを登録すると、レコードを追加するときに初期値と本文の雛形を選べます。
