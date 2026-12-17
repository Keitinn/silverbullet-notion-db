# SilverBullet Notion DB

SilverBullet の Markdown ページで、Notion のようなデータベースを管理するライブラリです。レコードは通常の Markdown ファイルで、拡張を外した後も本文と frontmatter を読めます。

## 対応する SilverBullet

全機能には **Edge** が必要です。3.0.1 安定版でも DB 作成とギャラリー表示ができます。詳しくは[安定版の対応表](docs/verification.md#公式安定版-301)を参照してください。調査時の基準は [72e7c3d](https://github.com/silverbulletmd/silverbullet/commit/72e7c3d72cdba8107796423bbe0518e811210a9b) です。検証に使った実行版はブラウザ検証の結果と区別して記録します。

## 導入

1. SilverBullet の Library Manager から URI を指定してインストールします。コマンドパレットの `Library: Install` でも開けます。URI は `github:Keitinn/silverbullet-notion-db/Library/Keitinn/Notion DB.md` です。配布タグがある場合は `github:Keitinn/silverbullet-notion-db@タグ名/Library/Keitinn/Notion DB.md` で版を固定できます。
2. 手動で導入する場合は、このリポジトリの `Library/` 以下を自分の Space の `Library/` に同じ相対パスで配置します。既存ファイルを上書きしないでください。
3. 全ページを再読み込みし、コマンドパレットに **Notion DB: Create database** が出ることを確認します。ZIP 取り込み用プラグも導入済みであれば **Notion DB: Import ZIP** が出ます。

## 表示言語を切り替える

Notion DB の画面を日本語に固定するには、Space の `Library/Config` ページに次のブロックを追加し、保存後に再読み込みします。既に `notionDB.language` を指定している場合は、その行の値だけを変更します。

```space-lua
config.set("notionDB.language", "ja")
```

| 設定値 | 表示 |
| --- | --- |
| `"ja"` | 日本語に固定 |
| `"en"` | 英語に固定 |
| `"auto"` または未設定 | [日本語化フォーク](https://github.com/Keitinn/silverbullet/tree/ja)の切り替えボタンがあるときは本体の表示言語に従います。それ以外の通常のブラウザでは、日本語環境なら日本語、ほかは英語です。 |

この設定は Space 内で共有します。利用者ごとに言語を変えたいときは `"auto"` を使ってください。開いている入力ダイアログや ZIP 取り込み画面は、開き直すと新しい言語になります。手動で更新するときは `Notion DB.md` と `notion-db-import.plug.js` を同じ版にそろえます。

**翻訳されるのは操作用のラベルや案内だけです。** データ移行は不要です。たとえば既定の表タブは「表」と表示されますが、保存済みのビュー名が `Table` なら `Table` のままです。列名・選択肢・レコード本文や値もそのままです。

コマンドはどちらの言語でも `Notion DB: Create database`、`Notion DB: Import ZIP` など従来の英語名で検索できます。本体の共通ボタン、カレンダーの日付見出し・曜日、ZIP 画面の外枠のタイトル、ブラウザのファイル選択欄は、拡張の言語と異なる場合があります。[言語の判定と保存データの扱い](docs/design.md#i18n)

## 使い方

- **DBを作成:** **Notion DB: Create database** を実行し、名前、ID、列を入力します。選択肢・参照先DB・集計用リレーションは別々の欄に表示され、参照先は既存DBまたは作成中のDBから選べます。列キーは `col_` で始め、ID は半角英小文字、数字、ハイフンを使います。データは `Databases/<id>` の定義ページと、`notion-db/<id>` タグを持つレコードページに保存されます。
- **表（Table）**：型付き列を編集、並べ替え、絞り込めます。集計列は読み取り専用です。右端に影が見えたら表を横にスクロールできます。省略されたパスや URL はポインターを重ねると全文を確認できます。
- **ボード（Board）**：初期状態では最初の選択肢・ステータス・チェック列でカードを分類します。ビューごとに **ビュー設定 → グループ列**（View settings → group）で変更できます。レーンの移動で元のレコードが更新されます。
- **カレンダー（Calendar）**：初期値は最初の日付列です。「カレンダーの日付列」（Calendar date column）で使う日付列を選べます。月・週を切り替え、ドラッグで元レコードの日付を移動します。
- **ギャラリー（Gallery）**：レコードをカードで表示し、カードから元のページを開けます。表紙にはテキスト列または URL 列を指定できます。Space 内の画像は相対パスで指定します。外部画像 URL は手動で読み込み、Space 内の SVG は表紙として表示しません。
- **リレーションと集計:** 別DBに属するレコードを参照します。件数、数値の合計、最新日付を表示できます。集計値は Markdown に書き戻さず、集計の連鎖は行いません。
- **サンプル:** 実データを含まない [`examples/space/`](examples/space/) を空の検証用 Space にコピーします。先に `Library/` を導入し、再読み込み後にサンプルのトップページを開いてください。既存 Space へコピーする場合は同名ファイルを上書きしないでください。

### 保存ビュー、列とテンプレート

- タブの横の **＋** または **… → ビューを追加**（Add view）でビューを作ります。**… → ビュー設定**（View settings）で絞り込み（複数指定はAND）、並び順、表示列、ボードの分類列、カレンダーの日付列を保存できます。名前の変更、複製、削除、左右への移動も **…** にまとめました。
- キーボードでは **…** にフォーカスして Enter で開き、↑・↓、Home・End で選んで Enter で実行します。Esc で閉じます。読み取り専用ではタブだけを表示します。
- **列とテンプレート**（Columns and templates）から列・選択肢・テンプレートを管理します。レコードの値に影響する変更では、件数を確認してから適用します。列の型を変えるとき、変換できない値は、確認後に元の値を `notionDBPreviousValues`（同名の項目があれば連番付き）に退避し、対象のセルを空にします。
- 数式の例: `[col_budget] * 2`、`[col_name] & " (draft)"`、`if([col_done], "Done", "Open")`、`daysBetween(today(), [col_due])`。計算結果は読み取り専用です。`[col_budget]` のように列キーで参照すると、列の表示名を変更しても式はそのまま動きます。
- テンプレートを登録すると、レコードを追加するときに初期値と本文の雛形を選べます。

## Notion ZIP の取り込み

**2 GB 級の ZIP** は [大容量 ZIP のローカル変換手順](docs/large-zip.md) を使います。Node.js 24 以上で `cd importer` → `npm ci --ignore-scripts` → `node large-zip.ts Export.zip --out ../notion-review`。Space 外の新規フォルダへ変換し、警告と件数を確認してから移します。PDF・動画などは対象外です。

**小さい ZIP を画面から取り込む場合：**

1. Notion から **Markdown & CSV** 形式でエクスポートします。
2. **Notion DB: Import ZIP** を開き、ローカル ZIP を選びます。
3. 推定された型を必要に応じて変更し、プレビューを更新します。保存先、警告、衝突を確認し、問題なければ **取り込む**（Import these files）を押します。ボタンが見えないときは ZIP 画面の枠内を下にスクロールします。プレビューは書き込みません。適用後に再読み込みしてスキーマを読み込みます。
4. ZIP は最大 16 MiB、展開後合計 48 MiB、1ファイル 8 MiB です。計画時と適用直前に既存ファイルとの衝突を確認し、同じ出力先への再適用は止めます。複数ファイルの書き込みは一括トランザクションではありません。別の操作が同時に同じパスへ書き込む状況は避けてください。ネスト ZIP や未対応の添付は取り込みません。

同一の Notion ID が確認できる場合だけ CSV と本文を対応付けます。元のビュー設定、型定義、数式、ロールアップは Notion の書き出しに含まれないため復元しません。Notion 本体や外部画像への接続は行いません。プレビューを確認してから、小さいエクスポートで試してください。

## 表とギャラリーの表示

表は本文幅の中で横にスクロールし、レコードの列が左端に残ります。リレーションは参照先の表示名を優先し、なければページ名を表示します。

ギャラリーの外部画像は自動で読み込みません。「外部画像です。クリックで表示」（External image. Click to show.）を押したカードだけ外部サイトに画像を要求します。参照元 URL は送りませんが、相手側に IP アドレスなどの通信情報が伝わります。

## 画面例

### 日本語と英語

同じ架空の DB を日本語化フォークで開いた例です。レコード名と列名はどちらの画面でも同じです。[検証方法と結果](docs/verification.md#i18n)

| 表示 | 日本語 | English |
|---|---|---|
| 表 | [![表（日本語）](docs/screenshots/i18n/ja-table.png)](docs/screenshots/i18n/ja-table.png) | [![表（英語）](docs/screenshots/i18n/en-table.png)](docs/screenshots/i18n/en-table.png) |
| ボード | [ボード](docs/screenshots/i18n/ja-board.png) | [Board](docs/screenshots/i18n/en-board.png) |
| カレンダー | [月](docs/screenshots/i18n/ja-calendar-month.png)・[週](docs/screenshots/i18n/ja-calendar-week.png) | [Month](docs/screenshots/i18n/en-calendar-month.png) / [Week](docs/screenshots/i18n/en-calendar-week.png) |
| ギャラリー | [ギャラリー](docs/screenshots/i18n/ja-gallery.png) | [Gallery](docs/screenshots/i18n/en-gallery.png) |
| ビューの操作 | [メニュー](docs/screenshots/i18n/ja-menu.png)・[ビュー設定](docs/screenshots/i18n/ja-settings.png) | [Menu](docs/screenshots/i18n/en-menu.png) / [View settings](docs/screenshots/i18n/en-settings.png) |
| DB の設定 | [新規作成](docs/screenshots/i18n/ja-create.png)・[自動列](docs/screenshots/i18n/ja-columns.png) | [Create database](docs/screenshots/i18n/en-create.png) / [Automatic columns](docs/screenshots/i18n/en-columns.png) |
| ZIP 取り込み | [プレビュー](docs/screenshots/i18n/ja-zip.png)・[操作ボタン](docs/screenshots/i18n/ja-zip-controls.png) | [Preview](docs/screenshots/i18n/en-zip.png) / [Controls](docs/screenshots/i18n/en-zip-controls.png) |

### ライトとダーク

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
| 人物（1人・複数人） | ![担当者と共同担当者、ライト](docs/screenshots/multi-people-light.png) | ![担当者と共同担当者、ダーク](docs/screenshots/multi-people-dark.png) |
| 作成者・作成日時・最終更新者・最終更新日時 | ![自動列、ライト](docs/screenshots/multi-audit-light.png) | ![自動列、ダーク](docs/screenshots/multi-audit-dark.png) |

### 人物と「自分の担当」

1. DB 作成時は **人物**（Person）を選びます。既存の DB では **… → 列とテンプレート → 列を追加**（Columns and templates → Add column）で列名を入力し、型を `person` にします。複数人を割り当てるときは **複数の人物を選択可能にする**（Allow multiple people）を有効にします。
2. 表のセルを押し、この Space にアクセスできるアカウント名を選びます。複数人の場合は選択を切り替え、**担当を保存**（Save assignments）で確定します。アカウントが削除されたらページを再読み込みしてください。保存済みの値は消さず **不明なユーザー**（Unknown user）と表示します。メールアドレス形式のユーザー名は対象外です。
3. ビューを追加して **… → ビュー設定**（View settings）で「フィルター」（filter）、人物列のキー、「自分を含む」（contains me）の順に指定します。同じビューでも、ログイン中の人ごとに該当する行だけが表示されます。アカウントを特定できない場合は該当行なしになります。

### 作成・更新情報を自動で記録する

**… → 列とテンプレート → 自動列**（Columns and templates → Automatic columns）で、DB ごとに **作成者・作成日時・更新者・更新日時** を個別に切り替えます。初期値はすべてオフです。表示列を指定したビューでは **ビュー設定 → 表示列**（View settings → columns）に対象列のキーを加えてください（下記の設計書を参照）。過去の作成者を推定したり、オフにした列の既存値を消したりはしません。

- 作成時は有効な項目にアカウント名と UTC 時刻を記録します。更新時は変更したレコードの更新欄だけを書き換えます。利用者名が必須なのに本人を識別できない場合は保存を中止します。
- **更新者**（Updated by）または **更新日時**（Updated at）を有効にすると、編集と更新情報を一緒に保存するため、表はセルのボタン、ボード・カレンダーはカードや予定のメニューから **編集：列名**（Edit 列名）を使います。この状態の DB ではドラッグを使いません。どちらもオフなら標準のドラッグ操作を利用できます。
- **Markdown を直接編集した場合、自動列は更新されません。** 本体の別機能や外部ツールの操作も対象外です。自動列は通常の frontmatter のため、改ざんを防ぐための監査記録ではありません。[公開 API と保存形式](docs/design.md#multi-c-people)

### 共有設定と個人設定

- 保存したビューの名前・種類・絞り込み・並び順・表示列は DB 定義ページの `dbViews` にあり、同じ Space の利用者で共有します。
- 最後のタブ、表の列幅、ボードのレーンの折りたたみは、アカウントごとにこのブラウザにだけ保存します。表の **… → ビュー設定 → 列幅**（View settings → width）で列キーを選び、幅を 6〜64 rem の整数で指定します。既定幅に戻すには `auto` を入力します。名前列のキーは `displayName` です。
- 設定画面を開いている間に他の利用者が定義ページを変えたら、保存時に「他の人が変更しました。開き直してください」と表示し、古い内容を書き戻しません。設定画面を開き直し、相手の変更を確認してから再度操作してください。この照合は排他ロックではなく、同時に照合を終えた場合やオフライン中の変更は本体の同期結果を確認してください。

### DB を特定の利用者だけに見せたい場合

SilverBullet の権限は **Space 単位** です。同じ Space 内の DB だけを非公開にはできません。機密性の異なる DB は最初から別 Space に作成し、管理者が Dashboard の対象 Space → Access で匿名アクセスを無効にし、必要な人だけに Read または Write を付与します。管理者は全 Space にアクセスできます。分けた Space それぞれに拡張を導入し、定義・レコード・添付画像は同じ権限の Space に置きます。広く共有した Space に参照先の情報や複製を残さないでください。異なる Space にまたがるリレーション・集計は対象外です。すでに閲覧されたデータを権限変更で回収することはできません。フィルターや非表示列は閲覧制限ではありません。[管理画面の手順](docs/multi-user-setup.md)
