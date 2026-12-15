# SilverBullet Notion DB：フェーズ0 調査・設計

調査日：2026-12-15。対象：[SilverBullet main @ 72e7c3d](https://github.com/silverbulletmd/silverbullet/tree/72e7c3d72cdba8107796423bbe0518e811210a9b) と同時点の [CHANGELOG](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/docs/CHANGELOG.md)。以下の Edge はこの main を指し、3.0.1 と混同しない。フェーズ0では実装・ビルド・テストは行わない。

## 結論

**Edge を初期対象とする Space Lua ライブラリを推奨する。** データベースは Markdown のページ群として保持し、表・ボード・カレンダーは本体ウィジェットを使う。独自実装は、操作を統合する作成フォームとタブ、ギャラリーの不足分、複数 DB の参照・集計、Notion ZIP 取り込みに限る。ZIP 取り込みだけは、ファイルの読み込み前にサイズを判定し、選択を取り消せるTypeScript プラグの iframe パネルを第一候補とする。解析と書き込みを分け、公開 API でのデータ受け渡しと権限確認が成立した場合に限り採用する。ZIP が理由で日常操作までプラグの iframe に移さない。

3.0.1 には Workbench/Data のスキーマ編集とページテンプレート作成があるが、表・ボード・カレンダーは CHANGELOG 上では Edge の追加機能。全機能を 3.0.1 向けに再実装しない。フェーズ1で対象コミットを固定し、起動時の API 検査を作る。必要な API がなければ対応版の案内を出し、データを書かない。

## 本体の既存機能と不足

| 機能 | できること | 不足・方針 |
|---|---|---|
| [widgets.table](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/libraries/Library/Std/Widgets/Table.md)（Edge） | query の結果をタグのスキーマで列にし、型に応じたセル編集、並べ替え、絞り込み、任意の行並べ替え。 | **既存で済む。** DB ページから条件と列設定を渡す。集計には `{label, value(obj), type, sortable, filter}` の読み取り専用算出列を使う。参照の表示は `{attribute, render(obj)}` で整え、本体が対象型を編集できない場合だけ別の操作を設ける。 |
| [widgets.board](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/libraries/Library/Std/Widgets/Board.md)（Edge） | enum / 単一値をレーンとしてカード表示。レーン間移動、カード編集、任意の順位付け、レーン折りたたみ。 | **既存で済む。** ボードはグループ列を選べる場合のみ利用可能にする。独自の Kanban は作らない。 |
| [widgets.calendar](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/libraries/Library/Std/Widgets/Calendar.md)（Edge） | 日付・日時列の発見、明示的な開始列、月・週・日表示、ドラッグによる移動・範囲変更。読み取り専用にも対応。 | **既存で済む。** タブから開始列を列キーの文字列で渡し、月・週を有効化。関数で返す値は読み取り専用なので使わない。実際のドラッグで元ページの frontmatter が変わり、本文や他列が変化しないことを E2E で確認する。 |
| [Live Object Edit](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/docs/Features/Live%20Object%20Edit.md) / [object API](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/docs/Reference/API/object.md) | 編集元に戻らずオブジェクトを編集できる。API は既存の frontmatter を更新し、作成もできる。 | **既存で済む。** 元オブジェクトの参照を保持し、一列の更新に既存 API を使う。DB 作成の一括操作や参照先候補の絞り込みは別途必要。 |
| [タグのスキーマ](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/docs/Reference/Concepts/Schema.md) / [Workbench/Data](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/docs/Features/Workbench/Data.md) | JSON Schema ベースの型・列定義、enum、ref、検証。Workbench で編集しテンプレートを作成できる。 | タグ・列定義は **既存で済む**。新規 DB の名前・列・参照先をまとめて入力し、タブ付きページまで作るフォームだけを追加。 |
| [query](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/docs/Reference/Space%20Lua/Integrated%20Query.md) / [Query Widgets](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/libraries/Library/Std/Widgets/Query%20Widgets.md) | タグ付きページの抽出、選択、絞り込み、並べ替え、グループ化・集計。Edge の Workbench に表示形式を追加可能。 | 抽出・グループ集計の基盤は **既存で済む**。スキーマで宣言する別 DB への参照・行単位のロールアップまでは自動化されない。汎用 SQL や独自インデクサーは不要。 |
| [ビュー](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/docs/Reference/API/view.md) / [プラグの view パネル](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/plug-api/types/manifest.ts) | Space Lua の view と、プラグの iframe HTML パネル。後者はモーダル・左右/下のドック、タブ、編集中ページへの追従を宣言可。 | 作成フォームは Lua の `view.define` のモーダルと DOM 入力を第一候補とする。ZIP 選択にはプラグのパネルを検証する。平坦な content にライブ/サンドボックス widget は返せない。プラグの iframe にも既存ウィジェットを直接埋め込まず、DB タブと表示はページ側に保つ。 |

## コミュニティとの重複

| 候補 | 重なる範囲と採否 |
|---|---|
| [Mr-xRed/silverbullet-libraries](https://github.com/Mr-xRed/silverbullet-libraries/tree/a20bb2fe404c4b5d9932a212a4af52e00b264f35) | KanbanBoard はインラインタスクのステータス管理が中心。FloatingJournalCalendar はジャーナルの日付付きファイル名が中心で、任意の DB の日付列に書き戻す機能の代替ではない。MediaGallery は任意の表紙フィールド、タグ付きページ・オブジェクト、一覧、フィルター等が重なる。公開ソースの再配布許可を確認できていないため流用・同梱しない。利用者が別途導入でき、安定した呼び出し口と互換性が確認できれば任意の連携先にする。そうでなければ本拡張のギャラリーは、Lua 不要のタブ・列指定・カードリンクに必要な最小限に留める。 |
| [dandimrod/silverbullet-kanban](https://github.com/dandimrod/silverbullet-kanban/tree/80abe8b62484c1d4d627fbe584b0edc53effd9fa) | MIT の既存プラグ。インラインタスクを扱う旧世代実装で、移動のファイル反映は README 上の未完了項目。コードを取り込まず、Edge のネイティブ board を使う。 |
| 参照・ロールアップ、Notion ZIP | 上記の確認対象に、今回の DB スキーマ連携・ZIP 取り込み全体を置き換えられる実装は確認できなかった。これは対象を絞った調査であり、任意のライブラリの不存在を意味しない。 |

## 保存形式と UI

- 1 DB = 人が編集できる Markdown 定義ページ 1 枚とタグ 1 個。定義に形式バージョン、安定した DB ID、タグ、名前、列（不変の機械キーと変更可能なラベル）、ビュー設定を保存する。項目は通常の Markdown ページ（1ページ=1行）で、DB タグと各列の値を frontmatter に保存する。本文は自由編集。タグ・属性・パスの衝突を事前に検証し、既存ページに上書きしない。
- 形式はテキスト=文字列、数値=有限の数値、日付=引用した ISO 日付、選択=列定義で許可した単一値、チェック=真偽値、URL=HTTP(S) URL、リレーション=参照先 DB の引用した wikilink（複数では配列）。同じ列名でも内部キーによって曖昧さをなくす。空欄と false/0 を区別する。日時のインポートではタイムゾーンと精度の扱いをプレビューで明示する。
- 作成コマンドで名前、列ラベル・型・選択肢・参照先を指定。既存のフォーム／入力コンポーネントを使い、プレビューで生成ページ・タグを確認後に保存。スキーマは DB 定義ページの検証済みデータから既存ライブラリが登録する。手入力や CSV から得た値を Lua ソースにしない。DB 定義を正とし、部分失敗時はこの操作で新規に作成した未変更ファイルだけを巻き戻す。再読込・再インデックスは公開 API の範囲で行う。
- DB ページはデータベースを表示する固定のページウィジェットを含む。表／ボード／カレンダー／ギャラリーの切替と表示項目を設定できる。非対応ビューに黙って切り替えず、例えば未設定の日付列は案内を表示する。クエリから得たオブジェクトと参照を維持したまま各ネイティブウィジェットを呼び、切替で破棄したリスナー等は解放する。状態キーは DB ID・ビュー ID 単位。編集権限がない場合は全変更 UI を無効とする。
- ギャラリーは同じ行集合を用い、指定した表紙列、カード見出し、ページリンクをグリッドに表示する。最初は Space 内画像を優先し、欠損・不正参照はプレースホルダー。外部画像を自動で取得しない。キーボード操作と読める代替テキストを提供する。

配布本体は `Library/Keitinn/Notion DB.md`（`tags: meta/library`、登録ブロックには `-- boot: true`）に置く。Library Manager では `github:Keitinn/silverbullet-notion-db@<tag>/Library/Keitinn/Notion DB.md` を版固定の候補にする。複数ファイルの取込みと補助プラグの配布形式はフェーズ1で確認する。手動導入では拡張のファイルを指定の `Library/` 配下に置き、本体のファイルを上書きしない。詳細は [Library 開発ガイド](https://edge.silverbullet.md/Development/Library%20Development) を参照。

## API の形（設計上の契約）

| 操作 | 入出力と責務 |
|---|---|
| `db.planCreate(spec)` / `db.applyCreate(plan)` | 名前・列・ビュー設定 → 検証済みの書込計画 → DB ID、ページ、タグ。フェーズ1で書込み順と再読込を検証。競合時は書込みを止める。 |
| `db.rows(dbId, options)` / `db.render(dbId, viewId)` | DB 定義から DB タグを解決し、`index.pages(tag)` と query で実ページを取得。表・ボード・カレンダーへ実オブジェクトを渡す。フィルターは型付き選択または固定条件とし、ユーザー入力を Lua として評価しない。 |
| `db.updateCell(dbId, pageRef, columnKey, value)` | ページの所属・列・型・編集可否を確認し、`object.update` で対象フィールドだけ変更。ネイティブウィジェットが直接書き込む箇所では本体の契約を利用し、リレーション等の独自 UI はこの入口を通す。競合・参照消失は明示し、新しい値を黙って潰さない。 |
| `db.resolveRefs(dbId, columnKey, refs)` / `db.rollup(row, spec)` | 指定した DB のページに絞って参照を解決し、件数・有限の数値の合計・最新日付を読み取り時に計算する。未解決は警告付きで原値を保持。重複参照は一意、ゼロは有効、空集合の件数・合計は 0、最新日付は未設定。最初は1段のみとし、他ロールアップを連鎖評価しない。 |
| `import.planZip(file, rules)` / `import.apply(planId)` | 選択されたローカル ZIP → 検証、対応付け、衝突、警告、保存先一覧のプレビュー → 承認した計画のみ実行。フォームと write adapter は共通の定義/行検証を使う。 |

リレーションの永続化では本体の wikilink と `schema.ref` を利用し、DB 固有の候補絞り込みと対象メンバーシップの検証を追加する。ページ改名後の参照更新は、frontmatter 内のリンクも対象かをフェーズ1で E2E 確認する。不成立なら、候補として安定した行 ID と参照の修復操作を設計し、黙って別ページに再接続しない。ロールアップを Markdown に書き戻さず、表では読み取り専用の明示的な表示とする。ネイティブの算出列に型を付けて渡し、元オブジェクトの属性と参照をすり替えない。

## Notion Markdown & CSV の取り込み

[Notion のエクスポート](https://www.notion.com/help/export-your-content) と [リレーション・ロールアップの FAQ](https://www.notion.com/help/relations-and-rollups#faqs) を対象とする。CSV の名前やセル内容だけでは元の列型、選択肢、ビュー、数式、ロールアップ定義は復元できない。リレーションもテキスト URL として出力され、自動で元通りにならない。

- iframe 自体はブラウザのオリジン分離境界ではない。パネルの HTML・スクリプトは固定し、輸入元の値はテキストとしてのみ描画する。ZIP の解析と書き込み判定は公開 syscall を経由してプラグの Worker で行う。
- プラグの iframe パネルのファイル入力で、読み込み前に `File.size` を確認する。キャンセル時は読み込み・書き込みゼロで元の画面に戻す。CSV と Markdown の対応を一意に確認できる ID・リンクから決める。同名だけで紐付けない。CSV 値は本文とは分け、Markdown 本文がない行もページ化する。見出し、BOM、改行を含む引用セル、空値、重複名を処理する。型は推定を見せて変更可能にし、日付や画像など不確かな変換は黙って適用しない。
- 同梱エクスポート内で検証できた ID のみリレーションを再接続する。見つからない対象、曖昧な ID、リレーション型未指定、ロールアップの元定義不在は警告し、原値を残せる。外部へ Notion URL や添付を取得しに行かない。添付対応は、許可済みの種類・サイズで同梱された画像に限定し、相対リンクを新しい安全な名前に付け替える。未対応添付はプレビューに出す。
- ZIP のエントリー数と圧縮前後のバイト数に上限を設け、絶対パス・親参照・シンボリックリンク・衝突・ネスト ZIP を拒否。出力先は通常ページ/添付専用のフォルダとし、`Library/` や設定には書き込まない。輸入元の実行可能な Space Lua・Space Style・テンプレートや式を実行させないように、保存前に無害化しプレビューに知らせる。
- ドライラン時には書き込みゼロ。実行直前に衝突を再確認し、既存ファイルの上書きはしない。展開をメモリ上で制限し、部分失敗は記録して再開可能にする。削除ロールバックをする場合も、この実行で作った未変更ファイルだけを対象とする。フェーズ1で、iframe 内のファイル選択、読み込み前のサイズ制限、キャンセル、公開 API を使ったバイナリ受け渡し、書き込み権限を検証する。標準の [`editor.uploadFile` 実装](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/client/plugos/syscalls/editor.ts#L638-L690) は全体を読み込んでから [`content: Uint8Array`](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/plug-api/types/client.ts#L100-L104) を返し、キャンセルでは入力を取り除くだけで Promise が完了しない。この固定版では採用しない。安全な上限とキャンセルが確認できる版に限って代替候補とする。

## フェーズ・テスト・停止条件

| フェーズ | 実施内容と終了時の判定 |
|---|---|
| 0（現在） | 調査・設計のみ。対象 main と CHANGELOG を確認し、本書を置いて承認まで停止。実装、`make test`、独自テスト、画面撮影は未実施。 |
| 1 | 承認後、Dot クラウドで user 領域の rustup と Node.js 24 以上を確認。ネイティブ widget の合成、DB 作成・スキーマの再読込、日付ドラッグの frontmatter 永続化と本文保持、ZIP のローカル入力・サイズ制限・キャンセル・公開 API でのバイナリ受け渡しと書き込み権限、改名/読み取り専用を架空サンプルで検証する。データ消失や改変を伴わないことを確認して停止・報告。 |
| 2 | 承認後、作成フォーム・ページ・4表示・リレーションとロールアップを完成。列と保存形式、ビュー設定、集計、閲覧権限、欠損・改名を単体/ブラウザテスト。報告して停止。 |
| 3 | 承認後、ZIP のドライラン/適用と不正入力対策を完成。正常、欠損、衝突、偽装パス、量制限、リンクの解決、本文の保持・無害化をテスト。報告して停止。 |
| 4 | 承認後、固定した本体で `make test`（Vitest、Cargo ワークスペース）と独自テストを実行。架空データのサンプルで表・ボード・月/週・ギャラリー等の操作を E2E。README に Library Manager / Library 配置、使い方、互換性、各表示の実画面を掲載。Dot ブラウザの localhost が不可なら Playwright ヘッドレス、なお不可なら撮影できなかった画面と実エラーを報告。 |

各フェーズで実際の出力・成功/失敗/未実行の区別・未完了・次の工程を日本語で報告し、承認なしで次には進まない。本体の改造、上流 PR・Issue・フォーラム投稿、Docker、sudo、有料 API、利用者の Mac、実データ、独自ホスティングは使わない。依存とライセンスを確認し、リポジトリは MIT。本体由来のコードを取り込む場合は元の著作権表示を残すが、現時点で取り込みは予定しない。

**停止条件:** 公開 API ではフォーム・タブ・ネイティブビュー・安全なファイルの取り込みのいずれかを実現できず、本体変更が必要と判断したら、変更も回避策の実装もせず停止する。再現・期待動作・不足 API・想定する最小変更案・変更しない場合の代案を報告し判断を待つ。Edge を使えない場合も、安定版で利用できる機能だけを先行させるか、正式リリースを待つかを勝手に決めない。


## フェーズA：安全な作成と互換性

- 選択 **(a)**：新規作成・ZIP 取り込みとも `Library/` に実行コードを生成しない。`Databases/<DB ID>.md` の frontmatter を正とする。拡張の固定ライブラリが DB 定義タグから検出し、読み込み時に構造を検証してスキーマ登録する。新規 DB を追加するためにライブラリをインストールし直す必要はない。
- 旧形式の DB は既存 frontmatter と固定の表示呼び出しをそのまま利用する。以前に生成済みの `Library/` ファイルはデータ削除・巻き戻しの対象にしない。自動移行は行わない。
- 書込み直前にファイル名の衝突を確認する。途中で失敗したら、成功を確認できた新規作成ファイルだけを逆順に調べ、作成時の内容と一致したものだけを削除する。削除できなかったパスを表示する。成功が確認できない書込みや途中から内容が変わったファイルを推測で消さない。この方式は複数利用者間の原子的トランザクションではない。
- 表・ボード・カレンダーは必要なネイティブ機能を利用できる場合だけ描画する。機能がない場合は「Edge版が必要です」と表示する。その表示の切替では Markdown や添付を書き換えない。ギャラリーは拡張による描画なので安定版でも利用できる。

- 同期ありの安定版 3.0.1 では、ローカルで削除成功後も部分失敗で作ったページがサーバーに残るケースを再現した。同期が有効な場合は補償処理の照合前と削除後に公開のファイル単位同期を待つ。同期できないときは、巻き戻しの確認ができないパスを報告する。

## フェーズB：保存ビュー、列編集とテンプレート

各DBの定義ページは、フロントマターの `dbViews` にビューを保存できる。ビューは固定の `id`、表示名 `name`、種類 `kind`、任意の `filters`（絞り込み）、`sort`（並び順）、`visible`（表示列）、ボードの `group` またはカレンダーの `date` を持つ。

```yaml
dbViews:
  - id: current-projects
    name: Current projects
    kind: table
    filters:
      - key: col_budget
        op: gt
        value: 50
    sort:
      - key: col_due
        desc: false
    visible: [col_due, col_budget]
```

タブの選択だけはクライアントに記憶し、ビューの設定変更は定義ページだけを書き換える。絞り込みは型付きのAND条件として評価し、入力をLuaとして実行しない。同順位の並びは入力順を保つ。タイトル列は移動先を見失わないよう表示し続ける。チェック列のボードにはチェックあり・なしのレーンを表示する。ビューのない旧定義は従来の4種類を表示し、移行は不要。カレンダーの日付列は保存ビューで選択でき、旧来の日付セレクターも引き続き使える。

列名を変えても内部キーを変えないため、レコードの書き換えは不要。値の削除や変更は影響件数を先に確認する。数式は専用パーサーでセルごとに評価し、エラーはそのセルに表示する。ステータスは `groups` 内の未着手・進行中・完了に属する単一選択。テンプレートは定義ページの `dbTemplates` に名前、初期値 `values`、本文 `body` として保存する。既存レコードとの名前衝突は拒否し、カレンダーの選択日やボードのレーンはテンプレートの初期値より優先する。

フェーズA〜Cは個別PRとして積み重ね、各フェーズの報告後は承認待ちせず進む。上のフェーズ0〜1の承認条件は当時の手順であり、追加フェーズには適用しない。本体改造、未確認の既存データ変更、解消できない完了条件の不足がある場合は停止する。

型変換ができない値は件数と扱いを確認画面で明示する。承認した場合だけ、その列を空にし、元の値を各レコードまたはテンプレートの `notionDBPreviousValues` に退避する。旧生成コードの登録は互換用に読み込めるが、同じDBでは定義ページを優先し、更新後の列定義を旧コードで上書きしない。

数式では列キー（例: `[col_budget]`）を推奨する。表示名による参照もできるが、その表示名を変えると、旧名で参照するセルはエラーになる。列名編集の画面でも注意を表示し、保存済みの式は勝手に書き換えない。
