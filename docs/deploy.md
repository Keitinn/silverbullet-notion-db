# Linux 1台での運用手順

ここに書いたのは運用担当者向けの手順。外部サーバーの構築や DNS・Google の設定は実施していない。大文字小文字を区別するローカルファイルシステムが使える Linux を例にする。

## 1. 本体の準備と初回セットアップ

1. [公式配布ページ](https://github.com/silverbulletmd/silverbullet/releases)から CPU に合う `silverbullet-server-linux-*.zip` を取得する。`sb-*.zip` はサーバーではなく CLI。表・ボード・カレンダーを使う場合は [Edge](https://github.com/silverbulletmd/silverbullet/releases/tag/edge) が必要。互換性は [検証記録](verification.md) を参照。
2. リリースに掲載された SHA-256 と `sha256sum` で求めた値を比較する。合わなければ実行しない。一般ユーザーの専用ディレクトリに展開し、バージョンとチェックサムを記録する。データは実行ファイルとは別の永続ディスクに置く。
3. 例として `$HOME/silverbullet/bin/silverbullet` に展開した場合は次のように起動する。初回は空のフォルダを使う。

```sh
umask 077
mkdir -p "$HOME/silverbullet/data"
cd "$HOME/silverbullet"
./bin/silverbullet --version
./bin/silverbullet --hostname 127.0.0.1 --port 3000 "$HOME/silverbullet/data"
```

4. 外部公開前に、[初期管理者と非公開スペースを作る](multi-user-setup.md#1-最初の管理者とスペース)。拡張の `Library/` 以下をスペースフォルダの同じ相対パスに配置し、再読み込みする。同名ファイルがあれば確認してから更新する。データフォルダの直下ではない。`publish` は公開用であり、この用途には使わない。

常時稼働させる場合は、初回起動を終了してから、一般ユーザーのサービス管理機能で同じコマンドを起動する。例：ユーザーの systemd が起動時にも有効な環境では、次の内容を `~/.config/systemd/user/silverbullet.service` に保存し、`systemctl --user daemon-reload` と `systemctl --user enable --now silverbullet` を実行する。ユーザーサービスがログアウトやOS再起動後も動作することを事前に管理者と確認する。

```ini
[Unit]
Description=SilverBullet server

[Service]
WorkingDirectory=%h/silverbullet
ExecStart=%h/silverbullet/bin/silverbullet --hostname 127.0.0.1 --port 3000 %h/silverbullet/data
UMask=0077
Restart=on-failure

[Install]
WantedBy=default.target
```

## 2. HTTPS 化：Caddy

Caddy を推奨する。証明書の取得・更新を自動化でき、本体が使う HTTP/2 とイベント配信にも対応する。追加の認証を自作せず、本体のログインをそのまま使える。

1. 公開するホスト名の DNS をこのサーバーへ向ける。運用担当者が [Caddy](https://caddyserver.com/docs/install) と証明書の永続保存先、外部からの TCP 80/443 の受け口を用意する。3000 番を直接外部に開けない。
2. Caddyfile の例。予約例示ドメインを実際のドメインに置き換える。特定のスペースのパスだけでなく、管理画面や OIDC コールバックを含むホスト全体を転送する。

   ```caddyfile
   notes.example.org {
       reverse_proxy 127.0.0.1:3000
   }
   ```

3. `caddy validate --config /path/to/Caddyfile --adapter caddyfile` で確認後、管理中の Caddy サービスに設定を反映する。要求URLのクエリ文字列を含む詳細ログを保存しない。証明書、HTTPSへの転送、`https://notes.example.org/.dashboard` のログイン画面を確認する。`/.events` はバッファリングしない。
4. 公開URLを本体に設定し、[Google ログインの手順](multi-user-setup.md#2-google-cloud-で作るもの利用者が実施) に進む。ローカル試験用のHTTP例外を本番で使わない。

## 3. バックアップと復元確認

- 更新前と定期的に、利用者の編集を止め、各ブラウザの同期完了を確認する。本体を停止する（上記の例なら `systemctl --user stop silverbullet`）。
- `data/` **全体**を隠しファイルや更新日時、権限を含めて別の保護された保存先へコピーする。標準の `spaces/` 以下の Markdown・添付ファイル・Library に加えて `spaces.json`、`server.json`、`users.json`、`authentication.json` 等も対象。スペースが外部フォルダを参照している場合は、そのフォルダも個別に保存する。Caddy の設定と証明書の保存先は別途管理する。
- 例として、保存先に暗号化済みで本人しか読めない別媒体のディレクトリを事前に作り、`BACKUP_DIR` に指定する。アーカイブ自体は暗号化されないため、公開領域や Git には置かない。

  ```sh
  umask 077
  archive="${BACKUP_DIR:?set a protected backup directory}/silverbullet-$(date -u +%Y%m%dT%H%M%SZ).tar"
  tar -C "$HOME/silverbullet" -cpf "$archive" data && tar -tf "$archive" >/dev/null
  ```

- コピー後、サービスを再開する（`systemctl --user start silverbullet`）。世代を分け、定期的に本番と分離した空の復元先へ展開して確認する。外部パスを本番から切り離し、外向き通信を止めた状態で、同じ本体バージョンで管理画面、権限、レコード、添付ファイルが戻ることを確かめる。復元先から本番のデータに書き込まない。

## 4. 更新と切り戻し

配布元の変更点を読み、更新前に上記のバックアップを取得する。新しいバイナリと拡張を別の場所に用意し、復元用コピーで先に試す。本番を停止し、旧バイナリと拡張を退避してから新しい版に入れ替える。再起動後、ブラウザを少し間隔を空けて2回再読み込みし、バージョン、既存DB、管理者・編集者・閲覧者のアクセス、SSOを確認する。不具合があれば新しい書き込みを止め、更新前のバイナリ・拡張・整合したデータの組み合わせに戻す。更新後のデータを無断で破棄しない。

本体：[バイナリ](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/docs/Administration/Server/Server%20Binary.md)・[設定とデータフォルダ](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/docs/Administration/Server/Configuration.md)・[TLS](https://github.com/silverbulletmd/silverbullet/blob/72e7c3d72cdba8107796423bbe0518e811210a9b/docs/Administration/Server/TLS.md)。Caddy：[自動HTTPS](https://caddyserver.com/docs/automatic-https)・[リバースプロキシ](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)。
