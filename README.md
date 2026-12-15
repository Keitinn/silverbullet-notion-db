# SilverBullet Notion DB

SilverBullet の Markdown ページで、Notion のようなデータベースを管理するライブラリです。レコードは通常の Markdown ファイルで、拡張を外した後も本文と frontmatter を読めます。

## 対応する SilverBullet

全機能には **Edge** が必要です。3.0.1 安定版でも DB 作成とギャラリー表示ができます。詳しくは[安定版の対応表](docs/verification.md#公式安定版-301)を参照してください。調査時の基準は [72e7c3d](https://github.com/silverbulletmd/silverbullet/commit/72e7c3d72cdba8107796423bbe0518e811210a9b) です。検証に使った実行版はブラウザ検証の結果と区別して記録します。

## 導入

1. SilverBullet の Library Manager から URI を指定してインストールします。コマンドパレットの `Library: Install` でも開けます。URI は `github:Keitinn/silverbullet-notion-db/Library/Keitinn/Notion DB.md` です。配布タグがある場合は `github:Keitinn/silverbullet-notion-db@タグ名/Library/Keitinn/Notion DB.md` で版を固定できます。
2. 手動で導入する場合は、このリポジトリの `Library/` 以下を自分の Space の `Library/` に同じ相対パスで配置します。既存ファイルを上書きしないでください。
3. 全ページを再読み込みし、コマンドパレットに **Notion DB: Create database** が出ることを確認します。ZIP 取り込み用プラグも導入済みであれば **Notion DB: Import ZIP** が出ます。

## 使い方

- **DBを作成:** **Notion DB: Create database** を実行し、名前、ID、列を入力します。選択肢・参照先DB・集計用リレーションは別々の欄に表示され、参照先は既存DBまたは作成中のDBから選べます。列キーは `col_` で始め、ID は半角英小文字、数字、ハイフンを使います。データは `Databases/<id>` の定義ページと、`notion-db/<id>` タグを持つレコードページに保存されます。
- **Table:** 型付き列を編集、並べ替え、絞り込めます。集計列は読み取り専用です。右端に影が見えたら表を横にスクロールできます。省略されたパスや URL はポインターを重ねると全文を確認できます。
- **Board:** 初期状態では最初の選択肢・ステータス・チェック列でカードを分類します。ビューごとに **View settings** の `group` で変更できます。レーンの移動で元のレコードが更新されます。
- **Calendar:** 初期値は最初の日付列です。`Calendar date column` で使う日付列を選べます。月・週を切り替え、ドラッグで元レコードの日付を移動します。
- **Gallery:** レコードをカードで表示し、カードから元のページを開けます。表紙にはテキスト列または URL 列を指定できます。Space 内の画像は相対パスで指定します。外部画像 URL は手動で読み込み、Space 内の SVG は表紙として表示しません。
- **リレーションと集計:** 別DBに属するレコードを参照します。件数、数値の合計、最新日付を表示できます。集計値は Markdown に書き戻さず、集計の連鎖は行いません。
- **サンプル:** 実データを含まない [`examples/space/`](examples/space/) を空の検証用 Space にコピーします。先に `Library/` を導入し、再読み込み後にサンプルのトップページを開いてください。既存 Space へコピーする場合は同名ファイルを上書きしないでください。

### 保存ビュー、列とテンプレート

- タブの横の **＋** または **… → Add view** でビューを作ります。**… → View settings** で絞り込み（複数指定はAND）、並び順、表示列、ボードの分類列、カレンダーの日付列を保存できます。名前の変更、複製、削除、左右への移動も **…** にまとめました。
- キーボードでは **…** にフォーカスして Enter で開き、↑・↓、Home・End で選んで Enter で実行します。Esc で閉じます。読み取り専用ではタブだけを表示します。
- **Columns and templates** から列・選択肢・テンプレートを管理します。レコードの値に影響する変更では、件数を確認してから適用します。列の型を変えるとき、変換できない値は、確認後に元の値を `notionDBPreviousValues`（同名の項目があれば連番付き）に退避し、対象のセルを空にします。
- 数式の例: `[col_budget] * 2`、`[col_name] & " (draft)"`、`if([col_done], "Done", "Open")`、`daysBetween(today(), [col_due])`。計算結果は読み取り専用です。`[col_budget]` のように列キーで参照すると、列の表示名を変更しても式はそのまま動きます。
- テンプレートを登録すると、レコードを追加するときに初期値と本文の雛形を選べます。

## Notion ZIP の取り込み

1. Notion から **Markdown & CSV** 形式でエクスポートします。
2. **Notion DB: Import ZIP** を開き、ローカル ZIP を選びます。
3. 推定された型を必要に応じて変更し、プレビューを更新します。保存先、警告、衝突を確認し、問題なければ明示的に適用します。プレビューは書き込みません。適用後に再読み込みしてスキーマを読み込みます。
4. ZIP は最大 16 MiB、展開後合計 48 MiB、1ファイル 8 MiB です。計画時と適用直前に既存ファイルとの衝突を確認し、同じ出力先への再適用は止めます。複数ファイルの書き込みは一括トランザクションではありません。別の操作が同時に同じパスへ書き込む状況は避けてください。ネスト ZIP や未対応の添付は取り込みません。

同一の Notion ID が確認できる場合だけ CSV と本文を対応付けます。元のビュー設定、型定義、数式、ロールアップは Notion の書き出しに含まれないため復元しません。Notion 本体や外部画像への接続は行いません。プレビューを確認してから、小さいエクスポートで試してください。

## 表とギャラリーの表示

表は本文幅の中で横にスクロールし、レコードの列が左端に残ります。リレーションは参照先の表示名を優先し、なければページ名を表示します。

ギャラリーの外部画像は自動で読み込みません。`External image. Click to show.` を押したカードだけ外部サイトに画像を要求します。参照元 URL は送りませんが、相手側に IP アドレスなどの通信情報が伝わります。

## 画面例

公式 Edge `1897d769` で撮影した架空のプロジェクトです。画像を選ぶと原寸で開けます。

| 表示 | ライト | ダーク |
|---|---|---|
| 表 | [![表（ライト）](docs/screenshots/light-table.png)](docs/screenshots/light-table.png) | [![表（ダーク）](docs/screenshots/dark-table.png)](docs/screenshots/dark-table.png) |
| ボード | [![ボード（ライト）](docs/screenshots/light-board.png)](docs/screenshots/light-board.png) | [![ボード（ダーク）](docs/screenshots/dark-board.png)](docs/screenshots/dark-board.png) |
| カレンダー（月） | [![カレンダー（月）（ライト）](docs/screenshots/light-calendar-month.png)](docs/screenshots/light-calendar-month.png) | [![カレンダー（月）（ダーク）](docs/screenshots/dark-calendar-month.png)](docs/screenshots/dark-calendar-month.png) |
| カレンダー（週） | [![カレンダー（週）（ライト）](docs/screenshots/light-calendar-week.png)](docs/screenshots/light-calendar-week.png) | [![カレンダー（週）（ダーク）](docs/screenshots/dark-calendar-week.png)](docs/screenshots/dark-calendar-week.png) |
| ギャラリー | [![ギャラリー（ライト）](docs/screenshots/light-gallery.png)](docs/screenshots/light-gallery.png) | [![ギャラリー（ダーク）](docs/screenshots/dark-gallery.png)](docs/screenshots/dark-gallery.png) |

## 検証

隔離した Space に架空データだけを入れ、Playwright で実際のライブラリの表示を開きます。既存の Space には接続しません。

```bash
export SB_BIN=/path/to/silverbullet
bash tests/acceptance/run.sh
bash tests/acceptance/run-phase-c.sh
SB_PHASE_C=readonly bash tests/acceptance/run-phase-c.sh
# 画面例を別ディレクトリに再生成する
SB_PHASE_C=screenshots SB_SCREENSHOTS=./captures bash tests/acceptance/run-phase-c.sh
```

Node.js と Playwright、および Chromium が必要です。必要に応じて `PLAYWRIGHT_MODULE`、`CHROMIUM`、`SB_PORT`、`SB_SCREENSHOTS` を指定してください。Notion ZIP プランナーのテストは `importer/` で `npm ci` を使って依存を導入し、`npm test` を実行します。

ZIP の実ブラウザ検証には [`tests/import/run.sh`](tests/import/run.sh) を使用します（Python の Playwright が必要です）。成功・失敗・未実施の詳細は [検証記録](docs/verification.md) を参照してください。

ライセンス: [MIT](LICENSE)

## 旧版からの移行（任意）

以前に作ったDBは、定義ページのfrontmatterが残っていればそのまま開けます。サンプルからは古い自動生成ページを外しました。実際のSpaceでは、新版を入れても自動削除しません。

1. Spaceをバックアップし、他の人が編集中でないことを確認します。
2. 書き込み可能なアカウントで `Notion DB: Remove legacy generated files` を実行します。
3. `Library/Keitinn/Notion DB Generated/` 直下の旧生成ページと、対応する `Databases/<ID>.md` の定義を照合した一覧を確認します。削除する場合だけ **Ok** を選んで再読み込みします。**Cancel** は何も変更しません。

定義不足、手動で変更したコード、列の不一致などがあれば一括削除を中止します。DB本体やレコードを削除するコマンドではありません。問題がある場合は削除を急がず、先に対応する定義ページを確認してください。

## 複数人で使う

[サーバーを準備する](docs/deploy.md) → [管理者・編集者・閲覧者と Google ログインを設定する](docs/multi-user-setup.md)。認証・権限・同期は SilverBullet 本体を利用します。DBごとに閲覧者を分ける場合は、DB定義・レコード・添付をアクセス制限した別スペースに置きます。ビューのフィルターは権限ではありません。

閲覧者の表には編集操作が出ません。下の同時編集例では、管理者が Budget を 175、編集者が Estimate を 25 に変更し、同じレコードの両方の値が閲覧者の画面に残りました。同じセルの競合では、フロントマターに競合マーカーが残り、レコードが表から消える場合があります。DBから作り直さず、元のMarkdownを開いて両方の値を比較し、解決してください。[実測結果と注意点](docs/verification.md#multi-b)

| 画面 | ライト | ダーク |
| --- | --- | --- |
| 閲覧者 | ![閲覧者の表、ライト](docs/screenshots/multi-viewer-light.png) | ![閲覧者の表、ダーク](docs/screenshots/multi-viewer-dark.png) |
| 同じレコードの別々の列を同時編集した後 | ![同時編集後、ライト](docs/screenshots/multi-concurrent-light.png) | ![同時編集後、ダーク](docs/screenshots/multi-concurrent-dark.png) |
