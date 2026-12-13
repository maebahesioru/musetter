# Sikotter 運用メモ：ミラー同期リレーとメール送信

最終更新: 2026-11-01

## 1. ミラー同期（X 投稿の取り込み）

### 構成
```
コンテナ (sikotter) --HTTP--> メインPC:18987[^1] --HTTPS--> search.yahoo.co.jp
                                    (Mullvad 経由の出口)
```
[^1]: 実際のポートは 18787。

- Coolify ホストの公開IP（120.75.187.71）は Yahoo! JAPAN から **HTTP 500「ご覧になろうとしているページは現在表示できません」** で拒否される。
- メインPC（192.168.1.4）からのアクセスは 200 で通るため、PC 上に中継サーバを立てて迂回している。
- 中継サーバ: `~/yahoo_relay.mjs`（`/realtime-search` → `/realtime/search` にパスを変換して中継。それ以外のパスは 404）
- systemd ユーザーサービス: `yahoo-relay.service`（`systemctl --user status yahoo-relay`、`Restart=always`）
- UFW: `192.168.1.73` からのみ 18787/tcp を許可
- コンテナ側: `.env.production` の `YAHOO_PROXY=http://192.168.1.4:18787`

### 障害時の見方
| 症状 | 確認 |
|---|---|
| ログに `Aborted after 10 consecutive failures` | 中継PCが落ちている / IPが変わった / Mullvad が落ちた |
| `Cannot read properties of undefined (reading 'params')` | 上流が想定外のページを返している（中継のパス変換ミスでも起きる） |
| 中継の疎通確認 | `curl -sS -o /dev/null -w '%{http_code}\n' 'http://192.168.1.4:18787/realtime-search?p=ID%3Ahikakin'` |

### 負荷対策
全 661 ハンドルを 5 分ごとに叩くと上流（と Mullvad 出口）に負荷がかかるため、
`src/lib/scraper/sync-service.ts` の `HANDLES_PER_CYCLE = 150` で
**1周期150件のラウンドロビン**に変更した（全件巡回は約25分）。

## 2. メール送信（Resend）

### 現状：送信できない（ドメイン未認証）
```
POST https://api.resend.com/emails
{"message":"The zyuuzika.com domain is not verified. Please, add and verify your domain on https://resend.com/domains","name":"validation_error","statusCode":403}
```
`EMAIL_FROM=onboarding@zyuuzika.com` のドメインが Resend 側で未認証のため、確認メールは必ず失敗する。

### そのための挙動変更
- サインアップでメール送信に失敗した場合、レスポンスに `warning: "email_send_failed"` を返し、
  UI は「確認メールを送信できませんでした。下のアカウント番号とパスワードでログインできます。」と表示する。
- `/api/auth/signin` は **メール未確認でもログインを許可**し、`emailVerified: false` と
  `warning: "email_unverified"` を返す（確認メールが届かない環境で締め出されないため）。

### 恒久対応（要ユーザー作業）
1. https://resend.com/domains で `zyuuzika.com`（または `hikamers.app`）を追加
2. 表示される SPF/DKIM の DNS レコードを Cloudflare に登録
3. Verified になったら `EMAIL_FROM` をそのドメインのアドレスに変更して再起動
