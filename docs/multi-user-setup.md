# SilverBullet のアカウント・権限と Google ログイン

ログインと権限は **SilverBullet Server 本体**が管理する。この拡張にアカウントやパスワードを登録する必要はない。まず [サーバーの準備](deploy.md) を行う。ここでは `notes.example.org` を例にする。実際のホスト名に読み替えること。

## 1. 最初の管理者とスペース

1. まだ外部に公開せず、空のデータフォルダで本体を起動する。サーバー上で `http://127.0.0.1:3000/` を開く（別端末からは管理用の安全なローカル転送を使う）。初回セットアップでローカル管理者を作成し、最初のスペースを作る。初期管理者の認証情報はパスワード管理ツールに保管する。検証用の非対話セットアップは使い捨ての架空アカウント用で、本番のパスワードをコマンドラインには書かない。
2. `/.dashboard` → **Users** のユーザー作成画面で、編集者と閲覧者を別々に作る。ローカルログインなら Local、SSOなら下記の有効化後に SSO を選択。通常のメンバーの **Admin はオフ**。アカウント名にはメールアドレスではなく短い識別名を使う。
3. **Spaces → 対象スペースの設定 → Access** で、匿名・公開アクセスを **No access**（`none`）にする。各人の権限を設定し、**Save changes** で保存する。

| 役割 | 検証用の架空の名前 | 設定例 |
| --- | --- | --- |
| 管理者 | `atlas-admin` | 管理者。通常、全スペースを読み書きできる。 |
| 編集者 | `atlas-editor` | Read と Write。Runtime API は必要な場合だけ別途許可。 |
| 閲覧者 | `atlas-viewer` | Read のみ。Write はオフ。 |

**ログイン許可とデータへのアクセス許可は別。** 公開アクセスが許可されると、個人の設定より広い権限が残り得る。管理者はアクセス設定を変更できる立場なので、一般の閲覧者テストに使わない。DBごとに対象者を分ける場合は、DB定義・全レコード・関連資料を別スペースに置き、そのスペースの読み取り権限を制限する。非表示のタブやリストから外す設定はアクセス制御ではない。編集者は Markdown や Space Lua も変更できるため、信頼した人だけに限定する。

## 2. Google Cloud で作るもの（利用者が実施）

Googleとの実接続はこの検証の対象外。Google Cloud にログインするのは運用担当者本人。公開URLでHTTPSが機能することを確認してから進める。

1. SilverBullet の **Settings → Server** でサーバーの公開アドレスを確認する。例は `https://notes.example.org`。**Settings → Authentication → Set up SSO** で表示されるコールバックURLを控える。
2. [Google Cloud Console](https://console.cloud.google.com/) でプロジェクトを選択または作成する。**Google Auth platform → Branding** でアプリ名・サポート先などを登録し、**Audience** で利用対象を決める。組織に閉じるなら利用可能な場合は Internal、個人 Google アカウントも扱うなら External を選択する。必要に応じてテストユーザーを指定する。**Data Access** では本体が要求する `openid`・`email`・`profile` に限定する。Google Drive や Gmail へのアクセス権は不要。
3. **Clients → Create client → Web application** を選ぶ。**Authorized redirect URIs** には、上記のコールバックURLそのものを登録する。例：

   ```text
   https://notes.example.org/.auth/central/oidc/callback
   ```

   大文字・小文字、スキーム、ポート、末尾スラッシュまで一致させる。スペースが `/team/` でもパスに `/team` は加えない。これはリダイレクトURIであって JavaScript 生成元ではない。
4. 発行されたクライアントIDとシークレットは運用担当者が安全に保管し、本体の設定に直接入力する。チャット、スペース、Git、画面キャプチャ、ログには残さない。

Google公式：[同意画面と利用対象](https://developers.google.com/workspace/guides/configure-oauth-consent)・[Web アプリ用クライアント](https://developers.google.com/workspace/guides/create-credentials#web-application)・[OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)

## 3. SilverBullet の SSO を有効にし、利用者を絞る

| 項目 | 指定する値 |
| --- | --- |
| Provider | 組織のドメインも制限するなら **Google Workspace**。個人アカウントを個別許可する場合は **OpenID Connect**。 |
| Server address | 本体の中央ログイン用 HTTPS オリジン。Settings → Server から自動入力される場合はそちらを確認。 |
| Issuer URL | 汎用OIDCでは `https://accounts.google.com`。Workspaceでは本体がGoogleの発行者を選ぶ。 |
| Workspace domain | Workspace の場合のみ。例：`example.org`。署名済みの `hd` と検証済みメールを本体が確認する。単にメールの末尾を比較する方式ではない。 |
| Client ID / Client secret | 手順2で発行されたもの。 |
| Sign-in button label | 例：Google でログイン。 |

1. **Save and test sign-in** でテスト用ウィンドウを開き、表示された本人情報と組織を確認して **Enable SSO** を押す。テスト成功だけでユーザーは登録されない。設定を変更したら再テストする。
2. **Users → ユーザー作成 → SSO** で、許可する人ごとに Google が検証したメールアドレスと利用するアカウント名を登録する。既存の Local アカウントとは別。SSO に参加させる人だけを個別登録し、手順1の Access で対象スペースに必要な権限だけを付ける。最初のログインで発行者と識別子（`sub`）に紐付く。以後のメール変更では別人に自動で引き継がれない。
3. 別のブラウザプロファイルで、登録済みの人だけが対象スペースを開けること、未登録者が拒否されること、閲覧者に編集権がないことを確認する。退職等で利用を止める時は本体のアカウントも無効にする。

Workspace のドメイン指定は追加条件であり、ドメイン内の全員を自動登録する機能ではない。汎用OIDCで複数ドメインを一括許可する代わりに、上記の個人別許可を使う。Google側のテストユーザー設定だけを本番のアクセス制御にしない。ローカルアカウントでもログインできるため、管理者の復旧手段を確保し、不要なアカウント・匿名アクセスを残さない。

## 4. Google を使わずにテストする

テスト専用の [oidc-provider](https://github.com/panva/node-oidc-provider) を使う。署名鍵・クライアント設定・アカウントデータは試行ごとに作り、SilverBullet とテスト発行者をループバックだけで動かす。製品には含めない。開発用対話画面とインメモリ保存の警告は想定内であり、テスト発行者を公開・常設しない。ライセンスは [THIRD_PARTY_NOTICES.txt](../THIRD_PARTY_NOTICES.txt) を参照。

Node.js 24、Playwright と Chromium が用意された環境で、変数は各自の絶対パスに読み替える。

```sh
cd tests/multi-user/oidc
npm ci --ignore-scripts --no-fund --no-audit
SB_BIN=/path/to/silverbullet PLAYWRIGHT_MODULE=/path/to/node_modules/playwright CHROMIUM=/path/to/chromium npm test
```

本体の管理画面から発行者の有効化を行い、異なるブラウザコンテキストで、事前に登録した架空のユーザーのスペース利用と、未登録の架空のユーザーの拒否を自動検証する。Google固有の組織情報や本番の通信経路はこの試験では確認しない。

参照した本体の [SSOガイド](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/docs/Administration/Server/Single%20Sign-On.md)・[Dashboardと権限](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/docs/Administration/Server/Dashboard.md)・[コールバックURLの組み立て](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/server/src/auth/oidc/config.rs)・[ドメインと本人情報の確認](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/server/src/auth/oidc/client.rs)・[アカウントの対応付け](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/server/src/multi/users.rs)。
