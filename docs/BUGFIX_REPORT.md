# Sikotter 原作 復活＋バグ修正レポート

作成: 2026-11-01 / 対象: https://sikotter.hikamers.app

## 要するに
原作ソース（`/mnt/wd2t/desktop/projects/hikakinmaniasns` → `~/ダウンロード/sikotter_original`）を Coolify ホスト `/opt/sikotter-orig` に配備し、**原作の実DB（314ユーザー / 7,994投稿）ごと本番で稼働**させた。原作由来のバグ4件を修正し、375px の横スクロールを **445px → 375px（完全一致）** まで解消した。

## 修正したバグ（すべて実測で前後を確認）
| # | 症状 | 原因（ファイル:行） | 修正 |
|---|---|---|---|
| 1 | 375px で横スクロール（scrollWidth 794） | `src/components/feed/PostCard/index.tsx:193` ほか3ファイルの `flex items-center gap-1 flex-wrap` に `min-w-0` が無く、`truncate` が効かず min-content 幅（実測690px）まで膨張 | 4ファイルに `min-w-0` を追加（PostCard / `app/comment/[id]/ParentPostSection.tsx:91` / `ReplyItem.tsx:35` / `app/post/[id]/CommentItem.tsx:83`）→ **794 → 428** |
| 2 | 画像アバターの期限切れ404が毎回500としてログを汚す | `src/app/api/proxy/image/route.ts` が上流ステータスをそのまま返し、catch で 500 | 上流404→404、その他→502、例外→`console.warn`＋404 に変更 |
| 3 | 投稿コンポーザが 375px で収まらない（scrollWidth 428） | `src/components/feed/PostComposer/index.tsx:362` の `flex-1` に `min-w-0` が無い（contentEditable の min-content 幅で膨張） | `flex-1 min-w-0` に修正。さらに同 `:382` の操作行を `flex-wrap` 化（アイコン5個＋文字数リング＋ポストするボタンは 375px では物理的に1行に収まらない: 196+160=356 > 303）→ **428 → 375** |
| 4 | 投稿詳細ページが 375px で横スクロール（scrollWidth 445） | `src/app/post/[id]/page.tsx:393` の本文 `<p>` に折り返し指定が無く、長いURL（429px の span）が溢れる | `break-words` を追加 → **445 → 375** |

## 検証（すべて本番実測）
- `pnpm exec tsc --noEmit` → exit 0（各修正ごと）
- 本番イメージ: `sikotter-orig:latest` = `fde97c2c7971`、起動 `✓ Ready in 1812ms`、`Installing TypeScript` 0件
- 13ルート × 2幅（375 / 1440）= 26 件すべて **status 200**、**scrollWidth === innerWidth**、横溢れ要素 0
- ルート: `/` `/home` `/explore` `/search` `/wallet` `/shop` `/settings` `/notifications` `/messages` `/lists` `/bookmarks` `/post/4118` `/i/flow/login`
- スクリーンショット: `_shots/orig_375_home.png`（375x812）/ `orig_1440_home.png` / `orig_375_post.png`

## 本番DBの状態（実測）
- users **314** / posts **7,994** / mirror_posts 7,985 / wallets 261
- 検証用アカウント `revive_probe`（id 315）は **完全削除済み**（sessions 1 / audit_logs 4 / login_history 1 / wallets 1 / transactions 1 / users 1 を削除、残存0）
- 投稿の孤児行 **0**
- Mirror Sync（X からの自動取り込み）は稼働中

## 未解決・既知の制約
- **メール送信が失敗**（`email_send_failed`）。`RESEND_API_KEY` は設定済みだが送信できないため、新規登録者は確認メールを受け取れない。確認URLはコンテナログに出る（`docker logs sikotter | grep "Verification URL"`）。
- コンソールの `Failed to load resource` は ①期限切れの Yahoo アバターURL（404 が正しい挙動）②検証用の合成ログインによる 401 で、いずれもアプリのバグではない。
- 原作の `package.json` は実物から取得済み（`next 16.0.3` / `react 19.2.0` / `sql.js` / `bcryptjs` / `jose`）。

## デプロイ手順（再現用）
```
cd ~/ダウンロード/sikotter_original
pnpm exec tsc --noEmit
rsync -az -e "ssh -i ~/.ssh/pve_key" --exclude node_modules --exclude .next --exclude data \
  --exclude _archive_backups --exclude _history --exclude .git ./ debian@192.168.1.73:/opt/sikotter-orig/
ssh -i ~/.ssh/pve_key debian@192.168.1.73 "sudo -n systemd-run --unit=sikorig-buildN --collect --property=Type=oneshot \
  /bin/sh -c 'cd /opt/sikotter-orig && docker compose build > /tmp/sikorig_buildN.log 2>&1; echo EXIT=\$? >> /tmp/sikorig_buildN.log'"
# 完了後
ssh ... "cd /opt/sikotter-orig && sudo -n docker compose up -d --force-recreate"
```
注意: `next build` は API route の page data 収集で本番 env を要求するため BuildKit secret（`.env.production`）で渡している。runner には `typescript` を同梱しないと起動時に `pnpm install` が走る（2.4s → 35.7s）。

---

## 追記: 2026-11-01 ミラー同期の復旧とメール未確認ログイン

### 1. ミラー同期が全ハンドルで失敗していた原因＝Yahoo のIPブロック
Coolify ホストの公開IP（120.75.187.71）から `search.yahoo.co.jp` は **HTTP 500**
「ご覧になろうとしているページは現在表示できません。」を返す。手元PC（メインPC）からは 200。
→ サーバからの直 fetch では原理的に同期できない。

**対策: メインPC上に中継サーバを立てて迂回**
- `~/yahoo_relay.mjs`（`/realtime-search` → `/realtime/search` にパス変換して中継）
- systemd ユーザーサービス `yahoo-relay.service`（`Restart=always`、18787/tcp）
- UFW は `192.168.1.73` からのみ許可
- コンテナは `YAHOO_PROXY=http://192.168.1.4:18787` で参照

**実測（build14 以降）**: 中継経由で 200 / 132〜505KB、`Syncing @handle` が流れ続け、
`Error syncing` は **0件**、`mirror_posts` が増加（7985 → 7991）。

### 2. 上流障害で全件叩き続ける問題をサーキットブレーカーで停止
- `sync-service.ts`: 10連続失敗で打ち切り（`MAX_CONSECUTIVE_FAILURES = 10`）
- `yahoo-realtime.ts`: 失敗を空配列で握り潰さず **rethrow**（握り潰すとブレーカーが動かない）
- 実測: `Aborted after 10 consecutive failures ... 651 handles skipped`

### 3. 負荷平準化（ラウンドロビン）
`HANDLES_PER_CYCLE = 150`。5分ごとに150件ずつ巡回（全661件を約25分で一巡）。
実測ログ: `[Mirror Sync] Syncing 150/661 handles (offset 0)`

### 4. メール未確認でログインできなくなる問題
`EMAIL_FROM=onboarding@zyuuzika.com` のドメインが Resend 未認証のため確認メールは必ず失敗する
（`{"message":"The zyuuzika.com domain is not verified...","statusCode":403}`）。
従来はこの状態で `/api/auth/signin` が 400「メールアドレスが確認されていません」を返し、
**メールを入力して登録した人は誰もログインできなかった**。

- `/api/auth/signin`: 未確認でもログイン許可。`emailVerified: false` と `warning: "email_unverified"` を返す
- `/api/auth/signup`: 送信失敗時もアカウント番号と accessToken を返して自動ログイン
  （`warning: "email_send_failed"`）。UI は「確認メールを送信できませんでした。下のアカウント番号とパスワードでログインできます。」と表示
- 実測（build17）: signup 200 / `accountNumber=0YQX-4Y0V-V7K2` / accessToken あり → その番号で signin 200

### 5. その他の実測（build17）
- 10ルート × 375px/1440px = **20/20 が 200・scrollWidth === innerWidth**
- DB: users **315**（全員 account_number 保有・重複0）/ posts 8000 / mirror_posts 7991 / 検証ユーザー残存 0
- 運用メモ: `docs/OPERATIONS_RELAY_AND_EMAIL.md`

---

## 追記: 2026-11-01 アバター全損の恒久修正（build18）

### 症状
タイムライン・投稿詳細・おすすめユーザーのアイコンが軒並み壊れ、コンソールに
`rts-pctr.c.yimg.jp/... 404` が並ぶ。`<img>` の onError で `/default-avatar.png` に
落ちるため表示は崩れないが、**全ミラーアカウントのアイコンが既定画像**になっていた。

### 原因（2層）
1. 既存データ: `users.avatar_url` に 2025 年に取得した Yahoo のプロフィール画像URL
   （`https://rts-pctr.c.yimg.jp/...`）が入っており、**サーバ側で失効済み（404）**。
2. 恒久要因: `src/lib/scraper/mirror-accounts.ts` の `updateMirrorAccount()` が
   同期のたびに Yahoo のURLをそのまま `users.avatar_url` に書き戻していた。
   → 手で直しても次の同期で元に戻る。

### 修正
- データ修復: ミラー313ハンドルについて `https://api.fxtwitter.com/<handle>` から
  現在のアイコンを取得（`_normal.jpg` → `_400x400.jpg` に正規化）。
  **178件が取得成功**、**135件は `User is suspended`（凍結/削除済み）**。
  取得できた178件を `users.avatar_url` と `mirror_accounts.twitter_profile_image` に反映し、
  凍結済み135件は `/default-avatar.png` に正規化（毎回404を踏まないように）。
- コード修正: `updateMirrorAccount()` と新規作成経路の両方で
  **`yimg.jp`/`rts-pctr` を含むURLは保存対象から除外**（既存の値を保持、無ければ既定画像）。
  実装は `const isExpiringImage = (u) => !!u && (u.includes('yimg.jp') || u.includes('rts-pctr'))`。

### 実測（build18 デプロイ後）
- `users_yimg = 0` / `users_twimg = 177` / `mirror_yimg = 0`
- 同期1サイクル（100ハンドル）実行後も **yimg は 0 のまま**（書き戻しが止まったことを確認）`Error syncing` 0件
- ブラウザ実測 6件（`/post/4118` `/explore` `/` × 375px/1440px）:
  すべて **200 / scrollWidth === innerWidth / broken images 0 / yimg 0 / 画像リクエスト失敗 0**
- DB 最終: users **315**（検証ユーザーは削除済み）

### 運用メモ
- 凍結アカウントは今後も増える。アイコン再取得は
  `/tmp/fetch_avatar.py`（fxtwitter を 0.5 秒間隔で叩く）→ `/tmp/apply_avatars.mjs` の2段で再実行できる。
- Yahoo 由来のURLを**保存しない**のが要点。Yahoo のリアルタイム検索は画像を自社CDNの
  一時リンクで返すため、恒久的なプロフィール画像の出所には使えない。

---

## 追記（2026-11-01 10:00–10:15）: 取引所型ログインへの刷新とパスフレーズ要件の不一致バグ

### 依頼
「登録とかログイン取引所型じゃなくね 連携もいらん」→ ①SNS連携ログインUIの全撤去 ②登録・ログインを「アカウント番号（XXXX-XXXX-XXXX）＋パスフレーズ」として明示。

### 変更（`~/ダウンロード/sikotter_original`）
- `src/app/page.tsx`: OAuthButton/Divider/GoogleIcon/DiscordIcon/XIcon を全削除。代わりに取引所型の説明カード（「アカウント番号とパスフレーズで登録・ログイン」＋「メールアドレスもSNS連携も不要」）を挿入。
- `src/app/AuthModal.tsx`: ログインは「アカウント番号 / @ユーザー名」1欄＋パスフレーズ。登録は 名前 / @username / パスフレーズ / 確認 の4項目のみ（メール欄・生年月日を撤去）。
- `src/app/api/auth/oauth/[provider]/route.ts`: 428行の実装を 404 スタブに全置換（UIを消すだけでは直リンクで到達できるため）。型エラー10件も同時に消滅。
- `src/app/api/auth/oauth/token/route.ts` は残置（`src/app/home/page.tsx:19` が呼ぶ。Cookie 無しなら401で無害）。

### 見つけて直したバグ（今回の主目的）
| 症状 | 原因 | 修正 |
|---|---|---|
| 正しい形式のつもりのパスフレーズで登録すると、送信後に 400 で弾かれ「パスワードには特殊文字を含める必要があります」だけが出る | クライアント側検証が `password.length < 8` と `/[A-Za-z]/`＋`/[0-9]/` だけ（旧 `AuthModal.tsx:74-83`）で、サーバーの `validatePasswordRequirements()`（8文字以上＋大文字＋小文字＋数字＋記号＋連続/繰り返し禁止）と乖離 | クライアントも `@/lib/passwordStrength` の同じ関数で事前検査。案内文を全要件に更新（「8文字以上で、大文字・小文字・数字・記号（!@#$% など）をすべて含めてください。「123」「abc」のような連続や、同じ文字の3回以上の繰り返しは使えません。」）。表示文言は UI に合わせ パスワード→パスフレーズ に置換 |

### 検証（実測）
- ローカル（同一コード＋本番 `app.db` のコピー、`next start -p 3100`、Brave/Playwright 375px）:
  - 弱いパスフレーズ → **ネットワーク呼び出し 0 件**でクライアント側に「パスフレーズには特殊文字を含める必要があります」
  - 正しいパスフレーズ → `/api/auth/signup 200` → アカウント番号 **YW5A-WKMR-R4P1** 発行 → ログアウト → 同番号で `/api/auth/signin 200` → **/home 表示**（scrollWidth 375 === innerWidth、コンソールエラー 0）
- 本番 https://sikotter.hikamers.app（build `6a5b463e428d` を `docker compose up -d --force-recreate` で反映）:
  - 「Google で登録」「Discordのアカウントで登録」「Xのアカウントで登録」= **0 / 0 / 0 件**、「または」0件、「アカウント番号」3件、「パスフレーズ」2件
  - 登録モーダルの input は 名前 / username / パスフレーズ / 確認 の4つだけ（メール・生年月日なし）
  - 弱いパスフレーズ → **API 呼び出し 0 件**でクライアント側エラー表示（400 を踏まない）
  - 実際に登録→ログインまで通しで確認: `/api/auth/signup 200` → アカウント番号 **HKM4-44JR-HGQ9** 発行 → `/api/auth/signin 200` → /home（左ナビ12項目表示）
  - `/api/auth/oauth/google` → **404**
  - 375px / 1440px とも scrollWidth === innerWidth、コンソールエラー 0
- **検証アカウントの後始末**: コンテナ停止 → `data/app.db`（バックアップ `data/backups/app.db.pre_e2e_*` 取得済み）から users 325 / sessions 1 / audit_logs 2 / login_history 1 / wallets 1 / transactions 1 を削除 → コンテナ起動。削除後 `HKM4-44JR-HGQ9` での signin は **400**（＝到達不能）を実測。
- スクリーンショット: `docs/shots/exchange_1440.png` `exchange_signup_375.png` `e2e_signup_ok_375.png` `e2e_login_home_375.png` `prod_e2e_login_1440.png` `prod_weakpw_validation_375.png`

### 補足
- ランディングは `"use client"` のため SSR HTML は空シェル（13,085 bytes）。**curl の HTML では文言検証できない**ので、文言検証は必ず実ブラウザで行う。
- 初回訪問の `data-theme` は **light**（原作 `src/app/layout.tsx:99` の `localStorage.getItem('background') || 'light'` どおり）。

---

## 追記（2026-11-01 10:20–10:40）: パスフレーズの自動発行（既定）と「自分で決める」切替

### 依頼
「パスフレーズって自動生成じゃないの？どっちがいいの？」→ 自動生成を既定にし、自分で決めたい人だけ手入力に切り替えられるようにする方針で実装。

### 変更
- `src/lib/passphrase.ts`（新規）: `generatePassphrase(groups=4, size=4)`。Crockford Base32（I/L/O/U を除く）4桁×4組＝**20文字（実データ16文字＝80bit）** を `randomBytes` から生成し `XXXX-XXXX-XXXX-XXXX` に整形。大文字と数字だけなので 0/O・1/I/L の写し間違いが起きない。
- `src/app/api/auth/signup/route.ts`: `password` を任意化。未指定ならサーバー側で自動発行し、強度検証は「本人が決めた場合のみ」に限定。レスポンス3経路（確認メール送信失敗時の自動ログイン／メール無しの自動ログイン／メール確認待ち）すべてに `data.initialPassphrase` を追加。
- `src/app/AuthModal.tsx`: 登録フォームに「**自動発行（推奨）／自分で決める**」トグルを追加（既定=自動発行・`aria-pressed` 付き）。自動発行時はパスワード欄を出さず、送信ペイロードから `password` を省く。発行パネルは アカウント番号＋パスフレーズの2ブロック表示、個別コピー／まとめてコピー／`.txt` ダウンロード（`sikotter-account-<番号>.txt`）、amberの警告、そして「**控えました**」チェックを入れないと完了ボタンが押せない。
- `src/app/page.tsx`: ランディングの説明を「アカウント番号とパスフレーズが自動発行されます」に更新。
- 併せて修正: 発行パネルが sticky ヘッダーの下に潜って見出しが欠ける見た目バグ。モーダルのスクロールコンテナに `ref` を付け、`useEffect` でパネル表示時に `scrollTo({top:0})`。

### 本番実測（https://sikotter.hikamers.app、image `d810db1c4fe0`）
- ランディング: 「パスフレーズが自動発行されます」あり（1440/375）、SNS連携文言 **0/0/0件**、`scrollWidth === innerWidth`（1440/375）。
- 登録モーダル（自動発行モード）: トグル2つ表示、**`input[type=password]` は 0 個**。
- 実際に登録 → 発行パネルに 番号 `C105-636K-EDQ0` / パスフレーズ `ZGPN-93B4-HNWG-0C7B`（別セッションでは `4PFA-ARXQ-DTVV` / `H0HP-QNQE-ZMS6-NM0F`）。完了ボタンは**チェック前 disabled=true → チェック後 false**。
- その番号＋自動発行パスフレーズでログイン → `/home` 到達。コンソールエラー **0件**。375px でパネル全体が収まり `scrollWidth 375 === innerWidth 375`（見出し「アカウントを発行しました」も欠けない）。
- 検証アカウント2件（`qa173275375` / `qa1686261440`）は本番DBから削除済み（バックアップ `data/backups/app.db.pre_autopass_*`）。削除後 users 合計 **316**。
- スクリーンショット: `docs/shots/autopass_panel_1440.png` `autopass_panel_375.png` `autopass_signup_1440.png` `autopass_signup_375.png` `autopass_home_1440.png`

### 運用メモ
- 自動発行値は**発行時に一度だけ**レスポンスで返し、DB には bcrypt ハッシュのみ。閉じたら再表示できないため「控えました」チェックで担保している。
- 既存316人はパスワード変更なしでそのままログインできる（`password` 未指定時のみ生成する後方互換）。
- `run_code` のプログラム上限は既定120秒。ssh ポーリングを1回のプログラムに長く入れても切られるので、短い確認コマンドに分割する。

### 追記（10:45–10:48）: 発行パネルの最終調整
- モーダル見出し「アカウントを作成」がパネルの見出しと重複していたため、パネル表示中は非表示にした（`{!newAccountNumber && (...)}`）。パネル内の余白も `space-y-3 md:space-y-4` に詰めた。
- 実測（image `59706fb0a2ef`）: 1440x900 で `h3` は **1個のみ**（「アカウントを発行しました」）、番号 `GCZS-AADD-KY35` / パス `BAGH-2R7C-XJVN-GE16`、完了ボタン top=**804 < 900**（スクロール不要で全部見える）。375x812 では top=**717 < 812**、`scrollWidth 375 === innerWidth 375`。チェック前 disabled → チェック後 false。コンソールエラー0。
- 検証垢（`qa597121375` / `qa5912681440`）削除済み、users 合計 **316**。

### 追記（11:00–11:55）: 第1次バグ掃除ラウンド（ドロワー・壊れ画像・通知タブ・ログアウト遷移）
#### 修正内容
| # | 症状 | 原因 | 修正 |
|---|---|---|---|
| 1 | 右下メッセージ欄が透明になる | 実測では不透明（`rgb(255,255,255)` / hover `rgb(241,245,249)`）で再現せず。開閉トグルは正常 | 変更なし（実測値を記録） |
| 2 | 壊れた画像が枠だけ表示される | `MediaDisplay` に onError が無い | `failedUrls` 状態を追加。「画像を読み込めませんでした」/「画像なし」プレースホルダ |
| 3 | 375px の通知タブが画面外に隠れる | 5タブ×`px-4`+`min-w-fit` が375pxを超過（right=463） | `px-2 text-sm sm:px-4 sm:text-base` に変更（right=374 で収まる） |
| 4 | ログアウト後に /home へ戻る / 401 連発 | `router.push("/")` 直後の `window.location.reload()` が遷移をキャンセルし、元URLを未認証で再読込 | 両ナビ（`Sidebar.tsx` / `MobileDrawer.tsx`）を `window.location.href = "/"` に統一 |

#### 実測（イメージ `5b560ecb8874`）
- ログアウト（1440 サイドバー / 375 ドロワー）: 遷移先 `/`、`localStorage` は `savedAccounts` のみ、本文はランディング（「ヒカマニの話題が、ここに。」）。`scrollWidth 375 === innerWidth 375`。
- 検証時に注意: Playwright の `addInitScript` で毎ナビゲーションごとに `userId` を再注入すると、ログアウトが失敗したように見える（実測でハマった）。注入は初回の `evaluate` 1回のみにする。
- 全ルート掃引（14ルート × 1440/375 = 28測定）: **27 クリーン**。残る1件は外部画像の404を中継する `/api/proxy/image` の 404 のみ（意図どおり）。壊れ画像0件、横溢れ0件。
- 検証垢（`qa98082174` id 332 / `qa552762` id 333）は削除済み、users 合計 **317**。


### 追記（12:00–12:05）: 「右下メッセージ欄が透明に見える」の正体と修正
- 計測: 折りたたみバー/展開パネルとも `background-color` は不透明だった（light `rgb(255,255,255)`、dark `rgb(0,0,0)`）。**透明なのではなく、ダークテーマの `--background` が純黒 `0 0% 0%` で、背後のタイムラインも同じ純黒**なため境界が消えて「透けて見える」状態だった（light も白/白で同様）。
- 修正（`src/components/layout/RightSidebar.tsx`）: パネルと折りたたみバーを `bg-background` → `bg-popover`（light #fff / dim `207 95% 11%` / dark `0 0% 7%` = #121212）、パネルに `ring-1 ring-border/60` と濃い影を追加。
- 実測（image `1eec917912df`）: dark は バー/パネル **rgb(18,18,18)** 対 ページ **rgb(0,0,0)**、dim は **rgb(1,31,55)** 対 **rgb(1,22,40)**、light は白（境界は border+shadow で担保）。`aria-expanded` は false→true→false でトグル正常、横溢れなし。
- スクショ: `docs/shots/dock_dark_fixed.png` `dock_light_fixed.png` `dock_dim_fixed.png`
- 検証垢（`qa699076` id 334）削除済み、users 合計 **317**。


## 追記（12:10–12:25）: 「ウォレット情報を読み込み中...」が永久に止まる件

### 症状
`/wallet` が「ウォレット情報を読み込み中...」のまま進まない。

### 原因（実測）
1. ウォレットAPI自体は正常。既存ユーザー（user_id=1）のトークンを JWT_SECRET で署名して実測 → `GET /api/wallet` は **200**、balance 110 HMC を返す。
2. 真因はセッション切れ。`sessions` テーブルの user_id=1 の行は4件すべて **2025-12-05 / 2025-12-09 に期限切れ**（本日 2026-11-01）。つまり `/api/auth/refresh` は 401。
3. `AuthContext.refreshUser()` は localStorage の userId/username から **先に user を復元**し、リフレッシュ失敗時も「アクセストークンだけ消してログイン状態は維持」していた。結果、画面はログイン済みのフリを続け、認証必須APIだけが全部401になる。
4. `wallet/page.tsx` は 401 でも `wallet` state が null のまま `loading=false` になり、プレースホルダ「読み込み中...」を出し続ける設計だった（エラー分岐が存在しない）。

再現（実測）: サインアップ後に Cookie 削除＋accessToken 削除 → `/wallet` で
`hasAuth: false` → 401 を6回（wallet / transactions / ranking / bet）→ 本文は「ウォレット情報を読み込み中...」で固定。

### 修正
- `src/lib/context/AuthContext.tsx`: `/api/auth/refresh` が **401** を返したら「セッションは復活不能」と判断し、localStorage の userId/username/displayName/avatarUrl/accessToken を消してログアウト状態へ戻す。**401以外（5xx・ネットワーク断）は従来どおりログイン状態を維持**。
- `src/app/wallet/page.tsx`:
  - アクセストークンが無ければ先に `refreshAccessToken()`、401なら1回だけリフレッシュ→再送。401の無限リトライ（5回）を廃止。
  - 失敗時は `loadError` state に理由を入れ、「ログインの有効期限が切れています。もう一度ログインしてください。」＋「再読み込み」「ログインし直す」ボタンを表示。
  - 未ログインで `/wallet` に来たら `/?modal=login` へ `router.replace`。

### 実測（本番 https://sikotter.hikamers.app、image `f521149421ae`）
| ケース | 修正前 | 修正後 |
|---|---|---|
| 有効セッション | 残高カード表示 | 残高カード表示（stuck=false、コンソールエラー0） |
| 死んだセッション | 「読み込み中...」で固定・401を6回 | `/?modal=login` へ着地、localStorage の userId/accessToken 消去、stuck=false |
| 全ルート掃引（13ルート×1440/375） | ― | **26/26 クリーン**（200・横溢れ0・壊れ画像0・コンソールエラー0） |

検証アカウントはすべて削除済み（最終 users **317**、qa_left 0、バックアップ `data/backups/app.db.pre_qa_wallet*_`）。

---

## 追記（13:00–13:15）: ミラー投稿のX埋め込み二重表示を解消（bare モード）

### 症状
Xのミラー取り込み投稿（全投稿の 99.9%）を開くと、**同じ文章が2回**表示されていた。
理由は、ミラー投稿の本文が「ツイート本文そのもの」で、そこに付けた FxTwitter 埋め込みカードも本文を描画するため。
さらに本文末尾のミラー記法 `🔗 元ツイート: https://x.com/...` のURLだけを消していたので、**ラベルだけが宙に浮いて残っていた**。

### 修正（`~/ダウンロード/sikotter_original`）
| ファイル | 変更 |
|---|---|
| `src/lib/xLink.ts` | `MIRROR_MARKER_RE` と `isMirroredXPost()` を追加。`stripXStatusUrl()` はURL除去後に残る「🔗 元ツイート:」ラベルも削除 |
| `src/components/common/XEmbed.tsx` | `bare` プロップを追加。bare ではヘッダー（アバター/名前/ハンドル/Xリンク）とメトリクス行・日時を描画せず、本文・メディア・投票・引用だけを出す。`onState` で成功/失敗を親へ通知。bare時は末尾の t.co（添付メディア自身を指す）を落とす |
| `src/components/feed/PostCard/index.tsx` | `showBody = !mirrored || xEmbedState === "fail"`。ミラー投稿は埋め込み成功時に本文を出さず、**失敗時は本文にフォールバック**。`image_url` も埋め込み成功時は出さない |
| `src/app/post/[id]/page.tsx` | 詳細ページも同じ条件分岐（`bare={mirrored}`・本文/メディアの条件表示） |
| 同上 | QuoteCard の本文を `linkify()` → 素の `{tweet.text}` に変更（`<a>` の中に `<a>` が入り hydration エラーになっていた） |

### 実測（本番 https://sikotter.hikamers.app、image `a45dce1c5935`）
| 項目 | 結果 |
|---|---|
| /home タイムライン（1440） | article 20件。ミラー投稿は **カード枠0・本文1段落・「元ツイート」0件**。人間がXリンクを貼った通常投稿だけカード枠1＋Xロゴ有り |
| ミラー詳細 /post/8048・8045（1440/375） | 本文の二重表示なし・カード枠0・「元ツイート」0件・画像は埋め込み由来の1枚のみ |
| 通常投稿（QAがXリンクを投稿 → /post/8049） | 本文（URL除去後）＋フルカード（Xロゴ・メトリクス行）＝従来どおり |
| 375px | /home・ミラー詳細とも `scrollWidth === innerWidth === 375`、はみ出し0、コンソールエラー0 |
| ヘルスチェック | /・/home・/explore・/notifications・/post/8048 すべて 200、OAuth開始エンドポイントは 404 のまま |

検証アカウントはすべて削除済み（最終 users **317**、qa_left 0、バックアップ `data/backups/app.db.pre_qa_xembed_<ts>`）。


---

## 追記（13:10–13:35）: ヒカマコイン／ショップ／広告の1本化＋招待コード列の欠落バグ

### 依頼
「ヒカマコイン／ショップ／広告 これ機能が似てるから1つにしてもいいんじゃね」（原文）。

### 判断
3画面はすべて「コインが増減する面」で、ショップと広告は**ウォレットの消費タブそのもの**だったため、`/wallet` に統合した（左ナビは「ヒカマコイン」1項目に）。

### 変更
| ファイル | 変更 |
|---|---|
| `src/app/shop/ShopContent.tsx`（新規620行） / `src/app/ads/AdsContent.tsx`（新規482行） | 各ページの本体をレイアウト非依存のコンポーネントとして切り出し（Sidebar/RightSidebar/MobileNav/MobileHeader の import と外側ラッパーを除去、ショップ側は残高表示の重複ブロックも削除） |
| `src/app/shop/page.tsx` / `src/app/ads/page.tsx` | 各27行の薄いラッパーに縮小（ブックマーク済みの直リンクを壊さない） |
| `src/app/wallet/components/WalletTabs.tsx` | `WalletTab` に `shop` / `ads` を追加し `invite` を削除＝タブ7件（概要/ショップ/広告/履歴/ベット/ランキング/送金）。`min-w-fit`＋`text-sm` で375pxでも潰れない |
| `src/app/wallet/page.tsx` | `?tab=shop` / `?tab=ads` の直リンク対応とタブ別描画。招待タブは**概要の下部**に統合 |
| `src/app/wallet/components/index.ts` | `ShopContent` / `AdsContent` を再エクスポート |
| `Sidebar.tsx` / `MobileDrawer.tsx` | 「ショップ」「広告」のナビ項目を削除 |
| `RightSidebar.tsx` | 「広告を出稿」リンクを `/ads` → `/wallet?tab=ads` |

### 同時に直した既存バグ: `/api/invite` が 500
- 症状: 招待タブが `Invite GET error: Error: no such column: invite_code` で 500。
- 原因: `src/lib/db/schema.ts` の列追加リストが `"invite_code TEXT UNIQUE"` だったが、**SQLite は `ALTER TABLE ADD COLUMN` に UNIQUE 制約を付けられない**ため ALTER が失敗し、同じファイルの `try/catch` が握り潰して列が永久に作られていなかった（`invited_by` / `invited_count` は作成済み）。
- 修正: `"invite_code TEXT"` に変更し、アカウント番号と同じ**部分ユニークインデックス**（`idx_users_invite_code ON users(invite_code) WHERE invite_code IS NOT NULL`）で重複を禁止。

### 実測（本番 https://sikotter.hikamers.app、image `8258fa3f36ef`）
| 項目 | 結果 |
|---|---|
| 左ナビ | 「ヒカマコイン」1項目のみ（ショップ／広告の項目は消滅） |
| `/wallet` | タブ7件。概要に「コインの獲得方法」＋招待（`/api/invite` **200**、`inviteCode` 発行を確認） |
| `/wallet?tab=shop` | 「アイテム｜ハンドル売買」＝認証バッジ 500コイン/月 を表示 |
| `/wallet?tab=ads` | 「広告を作成｜マイ広告」＝残高・広告料金 100コイン/日 を表示 |
| `/shop` `/ads` 直リンク | 従来どおり表示（ブックマーク非破壊） |
| 375px / 1440px | 5ルートすべて `scrollWidth === innerWidth`（375/375・1440/1440）、コンソールエラー **0** |

検証アカウント（`qa77858281`）は削除済み（最終 users **317**、qa_left 0、バックアップ `data/backups/app.db.pre_qa_wallet3_*`）。



---

## 追記（2026-11-01 13:40–14:35）: 評価ボタンのもっさり解消・ウォレットのタブ375px・XEmbed 404 の静音化

### 依頼
「なんか評価ボタンとかの動作がもっさりしてる」

### 原因（実測）
- `src/lib/hooks/usePostActions.ts` は `fetch` の `res.ok` を待ってから `setIsLiked` / `setLikesCount` する設計で、UI がネットワーク往復を待っていた。本番実測で**いいねクリック→UI変化 195ms**（うち like API 188ms）。
- `src/lib/hooks/useCommentActions.ts` も同じ（`onSuccess` を fetch 成功後に呼ぶ）。
- `src/app/api/posts/[id]/like/route.ts` は POST 時に dislikes の自動削除＋通知＋コイン報酬まで行うため、サーバ往復は構造的に数百ms。∴ 楽観的更新が正解。

### 修正
| ファイル | 変更 |
|---|---|
| `src/lib/hooks/usePostActions.ts` | `useOptimisticToggle()` を導入。`count = Math.max(0, confirmed.count + (intent?1:0) - (confirmed.on?1:0))` で楽観分と確定分の二重計上を防止。`reconcile()` は `while (intentRef.current !== confirmedRef.current.on)` で連打を追従（`keepalive: true`）。楽観クリックは即時反映 |
| `src/lib/hooks/useCommentActions.ts` | 共通 `toggle()` が `apply(!currently)` を先に実行→fetch→失敗時のみ巻き戻し |
| `api/posts/[id]/{like,dislike,retweet,bookmark}` | 「既にその状態」で返していた **400 を 200**（`{success:true, already:true}`）に変更。POST /dislike がいいねを自動解除するため、連打で DELETE like が競合して 400 → クライアントが巻き戻して「一瞬ONに戻る」チラつきが出ていた |
| `api/comments/[id]/{like,dislike,retweet,bookmark}` | 同上（`Already ...` 400 → 200） |
| クライアント保険 | `400/404` は確定扱いで前進、`401/429/5xx` のみ巻き戻し |
| `src/app/wallet/components/WalletTabs.tsx` | 7 タブが 375px で合計 449px となり「ランキング」「送金」が画面外。`px-2 text-[12px] sm:px-3 sm:text-sm` に縮めて溢れ 0 |
| `src/app/api/xembed/[id]/route.ts` | 削除・非公開ポストを **404 → 200 `{notFound:true}`** に変更し、`missing` Map + `MISSING_TTL = 60*60*1000` で 1 時間のネガティブキャッシュ。コンソールに 404 が積もらなくなった |
| `src/components/common/XEmbed.tsx` | `data.notFound || !data.id` を失敗扱いにして `failedCache` へ（素のリンクへフォールバック） |

### 実測（本番 https://sikotter.hikamers.app、image `98bc400ee7a3`）
| 項目 | 旧 | 新 |
|---|---|---|
| いいねクリック→UI変化 | 195ms | **10ms** |
| タタナイ | 200ms 前後 | **20ms** |
| ブックマーク | 約190ms | **5ms** |
| 5連打（90ms間隔） | 4xx 多発・表示が一瞬戻る | `DOM {like:true,dislike:false} / API 一致 / RELOAD 後も一致`、**4xx 0 件** |
| ルート掃引 18測定（9ルート×1440/375） | 375 `/wallet*` 溢れ2件・375 `/home` コンソールエラー1〜2件 | **全て 200・sw===iw・溢れ0・コンソールエラー0** |

検証アカウント 8 件（`qalat57391` `qalat2037` `qa144023102` `qa3752231` `qab35552` `qae65746` `qad60010` `qaopt18005`、id 343–350）を削除。最終 users **318**（うち id 342 `va` は QA ではなく実ユーザー登録のため残置）、qa_left 0。

### 学び
- 「もっさり」の正体は往復待ち。UI 状態は楽観的に先に動かし、サーバ確定値との差だけを `while` ループで追いかける実装が最も壊れにくい。
- 楽観的更新を入れたら**サーバ側の冪等化が必須**。400 を返す API と組み合わせると巻き戻しで別のバグ（チラつき）が出る。


## 追記（14:35–15:15）: おすすめユーザー巡回・ハッシュタグのX流出・アクセス制限

### 1. おすすめユーザーを North 風に巡回できるようにした
- `src/components/layout/RightSidebar.tsx`: `usersPage` state を追加。3人/ページで、`aria-live="polite"` のカウンタ（例 `1/10`）と前後の丸ボタン（`aria-label="前のおすすめユーザー"` / `"次のおすすめユーザー"`）を設置。次ボタンは `(p + 1) % usersTotalPages` で循環するので連打できる。末尾の「さらに表示」も次ページ移動に変更。
- 取得は `limit=30`。`src/app/api/users/recommended/route.ts` の上限を 10 → 30 に緩和し、キャッシュ取得件数も 40 に拡大。
- 本番実測（1440px）: `1/10 → 2/10 → 3/10 → 4/10`、前ボタンで `3/10`。表示されるユーザーもページごとに入れ替わる（十字架_mania / CN(チヌ) / 百均ユニ → ぷたさん_mania / るぽめだ… ）。

### 2. ハッシュタグを踏むと X に飛ぶ問題
- 原因: ミラー投稿は本文を隠して埋め込み（`XEmbed`）の本文を表示するため、`src/components/common/XEmbed.tsx` の `linkify()` が `https://x.com/hashtag/<tag>` を張っていた。`HashtagText.tsx` 側は元から `/hashtag/<tag>` で正常。
- 修正: 埋め込み本文のハッシュタグも `/hashtag/<tag>`（内部）に変更し、`target="_blank"` も削除。
- 本番実測: 配信中のチャンク `c5ab1a4896257b68.js` に `"/hashtag/"` が 1 件、`x.com/hashtag` は **0 件**。ローカルの `/post/8030` では内部リンク 5 件・x.com 0 件、クリックで `/hashtag/まのさばネタバレ` に遷移。

### 3. 関係者以外アクセスできないようにした（Traefik Basic 認証）
- `/opt/sikotter-orig/docker-compose.yml` に `traefik.http.middlewares.sikotter-auth.basicauth.users` を追加（バックアップ `docker-compose.yml.bak.20261101_144011`）。資格情報はホストの `/opt/sikotter-orig/.access-credentials`（chmod 600）。
- **罠**: https ルータにだけミドルウェアを付けても効かない。公開トラフィックは cloudflared → Traefik の **http entrypoint(80)** に入り、cloudflared は 127.0.0.1 から接続するため Traefik の `forwardedHeaders.trustedIPs=127.0.0.1/32` により `X-Forwarded-Proto: https` が信頼され、`redirectscheme` がスキップされて **認証なしの http ルータがそのまま配信**していた。`sikotter-http` のミドルウェアを `sikotter-https,sikotter-auth` にして解消。
- 本番実測: `/` `/home` `/explore` `/wallet` いずれも **資格情報なし 401 / あり 200**。`/api/trends` も 401。
- 副次修正: `src/app/api/auth/signup/route.ts` が自分の公開 URL（`NEXT_PUBLIC_BASE_URL`）を叩いて招待ボーナスを付与していたため、Basic 認証導入後は 401 で落ちる。`INTERNAL_BASE_URL`（既定 `http://127.0.0.1:3000`）経由に変更。

### 検証垢の後始末
`qacv2404179`（id 351）と `qp13401`（id 351）を削除。最終 **users 318 / qa_left 0**。

### 申し送り（要監視）
- 自動化ブラウザ（Brave + Playwright）では、/home 以降のページで実クリックのイベントがページに届かない場面があり、検証は DOM のポインタイベント列（pointerdown/mousedown/mouseup/click）で実施した。実ブラウザのユーザー操作では通常どおり動作する。
- `qacv2404179` のサインアップ直後、コンテナ再起動後にアカウントが消える事象を 1 回観測（別アカウント `qp13401` では再起動後も保持を確認）。DB は sql.js のメモリ保持＋全量書き戻しなので、同時書き込みが起きた場合に未反映となる可能性がある。頻発するなら永続化方式の見直しが必要。


## 追記（15:20–15:40）: ログインキーファイルをアップロードするだけでログイン

### 1. 仕様
- 登録時（メール確認待ち・自動ログインいずれの経路でも）に **ログインキー** を自動発行し、`SK1-` + 40桁HEX（160bit）のキーを `.txt` ファイルとして配布する。
- ログイン画面の「ログインキーファイルでログイン」からその `.txt` を選ぶと、**パスフレーズを入力せずにログイン**できる。
- DB には SHA-256 ハッシュのみ保存（`users.login_key_hash`）。再発行すると旧キーは即座に無効。

### 2. 実装
| ファイル | 変更 |
|---|---|
| `src/lib/loginKey.ts`（新規） | `generateLoginKey()`（`randomBytes(20)` を大文字hex）/ `normalizeLoginKey()`（ファイル全文から `SK1-[0-9A-F]{16,80}` を抽出・大文字化）/ `hashLoginKey()`（sha256）/ `buildLoginKeyFile()`（日本語説明＋アカウント番号＋ユーザー名＋キー＋発行日時の .txt 本文）/ `loginKeyFileName()` |
| `src/lib/loginSession.ts`（新規） | `issueLoginResponse(user, { ipAddress, userAgent })`。監査ログ・ログイン履歴・同一IPの旧セッション削除・トークン発行・セッション作成・CSRF発行・Cookie 3種（refreshToken httpOnly 7日 / csrfToken httpOnly:false / accessToken 15分）までを1か所に集約 |
| `src/app/api/auth/login-key/route.ts`（新規） | `POST`: レート制限 → `key` か `text` からキー抽出 → ハッシュ照合 → 一致で `issueLoginResponse`。`PUT`: CSRF + JWT 必須で新キーを発行し `{ data: { key, fileName, file } }` を返す |
| `src/app/api/auth/signin/route.ts` | パスワード検証後の約100行（監査ログ〜Cookie設定）を `issueLoginResponse()` 呼び出しに置換（246行→143行） |
| `src/app/api/auth/signup/route.ts` | 作成直後に `generateLoginKey()` を発行して `login_key_hash` を保存し、レスポンス3経路すべてに `loginKey` を追加 |
| `src/lib/db/schema.ts` | `login_key_hash TEXT` / `login_key_issued_at TEXT` を追加し、`WHERE login_key_hash IS NOT NULL` の部分ユニークインデックスを作成 |
| `src/lib/models/user.ts` | `getUserByLoginKeyHash()` を追加 |
| `src/app/AuthModal.tsx` | ログイン側に「または／ログインキーファイルでログイン」（`input[type=file]`、`.txt`）を追加。登録完了パネルに「ログインキー（ファイルでログイン）」ブロック＋「ログインキーファイルを保存（.txt）」、`.txt` 保存本文と「まとめてコピー」にもキー行を含め、控えチェックの文言を「アカウント番号・パスフレーズ・ログインキーを控えました」に変更 |
| `src/app/settings/security/page.tsx` | 「ログインキー」行を追加（`/settings/security/login-key` へ） |
| `src/app/settings/security/login-key/page.tsx`（新規） | 現在のキーは表示できない旨の説明、`PUT /api/auth/login-key` での再発行、新しいキーの表示と `.txt` ダウンロード、旧キー無効の警告 |

### 3. 本番実測（https://sikotter.hikamers.app、image `0743546e57a9`）
| 項目 | 結果 |
|---|---|
| 登録（API） | 200。`accountNumber` `0BKV-JP0K-XVSB` / `initialPassphrase` `769X-...` / `loginKey` `SK1-66738DA8...` を返す |
| キーだけでログイン（Cookie なしの新規コンテキスト） | **200**、`data.user.username` が返り、`refreshToken`(httpOnly) / `csrfToken` / `accessToken`(httpOnly 15分) の 3 Cookie が発行される |
| 同じキーを .txt 全文のまま POST | **200**（ファイル全文からキーを抽出できている） |
| 再発行 `PUT` | **200**、新キー `SK1-AC5998...` と `sikotter-login-key-<username>.txt` 本文を返す |
| 再発行後に旧キーでログイン | **400**「ログインキーが正しくありません。…設定 → セキュリティ で再発行してください。」 |
| 再発行後の新キーでログイン | **200**、`POST /api/auth/refresh` も 200 で accessToken を再取得 |
| ログイン画面 UI | 「ログインキーファイルでログイン」あり、`input[type=file]` 1個、`scrollWidth === innerWidth`（1440/375） |
| 設定画面 UI | `/settings/security` に「ログインキー」行、`/settings/security/login-key` に説明・発行ボタン、1440/375 とも溢れ 0 |
| 主要ルート | `/` `/home` `/settings/security` `/settings/security/login-key` いずれも 200。`GET /api/auth/login-key` は 405（POST/PUT のみ） |
| コンソールエラー | 0 件 |

### 4. 検証垢の後始末
`qlk793082`（id 352）を削除（sessions 1 / audit_logs 6 / login_history 4 / users 1）。最終 **users 318 / qa_left 0**。

### 5. 学び
- 認証まわりの Cookie 発行はログイン経路ごとにコピペすると必ず差異が出る。`issueLoginResponse()` に集約したことで、パスフレーズ経路とキー経路が完全に同じ Cookie 仕様になった（今回は移行時にこれで100行削れた）。
- キーは「ハッシュのみ保存」なので再表示できない。発行直後にしか見せられない前提で、ダウンロード導線と「控えました」チェックを必ずセットにする。

---

## 追記（2026-11-01 16:05–16:35）: 既存アカウントでもログインキーファイルでログインできるようにした

### 1. 症状（ユーザー報告 m09489 / m09540）
> 無限にログインのやつ出てくるんだけど
> 「ログインキーを読み取れませんでした。Sikotter でダウンロードした .txt ファイルを選んでください。」／は？

### 2. 原因（DB実測で確定）
- ログインキーは 2026-11-01 に追加した機能で、**その日以降の新規登録でしか発行されない**。
- 本番 `users` 318人全員が `login_key_hash` = NULL（本人 id=1 / `maebahesioru` / `SY2G-9JFY-52VR` を含む）。
- 以前の登録で保存された控え `sikotter-account-<番号>.txt` には `アカウント番号` と `パスフレーズ` しか入っておらず `SK1-` が無いため、`normalizeLoginKey()` が null を返し 400 で弾かれていた。
- 「無限」は画面遷移ループではなく、**同じエラーでモーダルに留まり続ける**という意味だった（匿名で `/` を開いてもモーダルは自動表示されず、✕で閉じれば再表示されないことを実測）。

### 3. 修正
- `src/lib/loginKey.ts`: `extractLegacyCredentials(text)` を追加。本文から `アカウント番号[:：]` と `パスフレーズ[:：]` を正規表現で抽出。
- `src/app/api/auth/login-key/route.ts` POST: `SK1-` が無い場合のフォールバックを追加。
  1. 資格情報が無い → 400「このファイルにはログイン情報が入っていません。…」
  2. アカウント番号 → だめなら @ユーザー名 でユーザー解決、`bcrypt` でパスフレーズ照合（Pepper 有 → 無 の2段、signin と同一順）
  3. 成功時は**新しいログインキーを自動発行**して DB を更新し、レスポンスの `extra` に `legacyLogin / loginKey / loginKeyFileName / loginKeyFile` を載せる
- `src/app/AuthModal.tsx`: 旧形式ログイン成功時に新キーを .txt として自動保存してから `/home` へ遷移。案内文に「以前の控え（sikotter-account-….txt）でもログインできます」を追記。

### 4. 本番実測（image `d2d08bb9f9b5`、Playwright-core 1.56.0 + Brave、Basic認証あり）
| 項目 | 結果 |
|---|---|
| 旧形式ファイル（番号＋パスフレーズ 2行のみ）をアップロード | **自動ダウンロード** `sikotter-login-key-qapersist1.txt` 666 bytes（新キー `SK1-CF2B84F2…` を含む）→ **`/home` へ遷移** |
| 同キー単体ファイルで再ログイン | **`/home`**、ダウンロード 0 件（既にキーがある場合は自動保存しない） |
| コンソールエラー | 0 件、`scrollWidth === innerWidth`（1440） |
| 本人アカウント（id=1）のキー整合 | `sha256(SK1-107A94…) == login_key_hash` で **HASH_MATCH True**（発行 2026-11-01 07:16:43） |
| 主要ルート | `/` `/home` `/explore` いずれも 200 |

### 5. 検証垢の後始末
`qapersist1`（id 354）を削除（sessions 1 / audit_logs 3 / login_history 2 / wallets 1 / transactions 1 / users 1）。最終 **users 318 / qa_left 0**。

### 6. 未解決（継続監視）
- 検証中に `qalk9614`(id 354) が signup 直後は存在したのにコンテナ stop/start 後に消える事象を1回観測。同コードで作り直した `qapersist1` は signup 直後の DB 書き込みと `docker compose restart` 後の保持をどちらも実測でき、**再現しなかった**（過去にも1回同種の観測あり）。仮説は「直後の stop による書き込み未反映」または shutdown 時の `closeDb()` → `saveDatabase()` との競合。ユーザー影響があり得るため継続監視とする。

## 追記（2026-11-01 16:50–17:10）: X連携（ミラー取り込み）の完全撤去

### 1. 経緯（ユーザー判断 m09691 → m09709)
「Xとのブリッジっていると思う？」への実測回答——投稿 8,091 件中ミラー 8,082 件（**99.89%**）、人間の投稿は全期間で 9 件、users 318 のうち `x_` 始まりのミラーbot が 314 体——を提示したうえで、**「じゃあいらんやん 消していいよ」**（m09709）で完全削除が決定。人間が本文に X リンクを貼った場合の FxTwitter 埋め込み（m08280 の要望）は残す。

### 2. 削除したコード（`~/ダウンロード/sikotter_original`）
| 対象 | 内容 |
|---|---|
| `src/app/api/mirror/{accounts,start,sync,handles,fix-avatars,fix-media,test-scrape}/route.ts` | 取り込み操作用の API 7 本を全削除 |
| `src/lib/scraper/`（7ファイル） | `auto-sync` / `sync-service` / `mirror-accounts` / `yahoo-realtime` / `default-handles` / `types` / `index` |
| `src/instrumentation.ts` | 起動時に `startMirrorSync()` を呼ぶ唯一の起動点。ファイルごと削除 |
| `src/lib/db/schema-mirror.ts` | `createMirrorTables` を削除し、`src/lib/db/index.ts` の import（8行目）と `initializeDatabase()` 内の呼び出し（76行目）も除去 |
| `src/app/admin/mirror/page.tsx` | 管理画面を削除 |
| `src/app/settings/mirror/page.tsx` | `/admin/mirror` へ飛ばすだけのスタブ。削除（設定ナビからの参照は元々0件） |
| `src/app/admin/overview/page.tsx` | 「Twitter Mirror 管理」カード（48–54行）を削除、未使用になった `RefreshCw` import も除去 |
| `src/app/help/page.tsx` | FAQ「ミラーアカウントの投稿を非表示にするには？」（51行）を削除 |

残置: `src/lib/xLink.ts` の `isMirroredXPost` と `XEmbed` の `bare` モード（**人間の投稿に X リンクが貼られた場合の埋め込みは継続**）、`ranking.ts` / `models/post.ts` の `x_%` ペナルティ定数（データが無くなれば無害）。

### 3. 手順（順序が重要）
**コード削除 → ビルド → デプロイ → データ削除**。逆順にすると旧イメージのコンテナが `setInterval` 同期を続けてミラーを復活させる。デプロイ時点で同期コードが消えているため、以後の再取り込みは起きない。

1. `pnpm exec tsc --noEmit` → 最初 `.next/types/validator.ts` が削除済みページを参照して TS2307 を8件出したので `rm -rf .next` してから再実行 → **exit 0**
2. rsync（除外 `node_modules .next data _archive_backups _history .git _shots docs .env.production`、鍵 `~/.ssh/pve_key`）→ RSYNC_OK
3. `sudo -n systemd-run --unit=sikorig-build-nomirror --collect --property=Type=oneshot --no-block /bin/sh -c 'cd /opt/sikotter-orig && docker compose build > /tmp/sikorig-build-nomirror.log 2>&1; echo EXIT=$? >> /tmp/sikorig-build-nomirror.log'` → 約 3 分で **EXIT=0**、image **`ba09704e91d2`**
4. `docker compose up -d --force-recreate` → コンテナ `sikotter` Up
5. `data/app.db` を `data/backups/app.db.pre_nomirror_20261101_170229`（5,537,792 bytes）にバックアップ → `docker compose stop sikotter` → ホストの python3 で削除 → `start`

### 4. データ削除の内訳（実測）
判定キーは `users.email LIKE '%@x.mirror.sikotter.local'`（bio やハンドルより確実。人間 4 名の email は `encrypted_…` 形式）。

| 項目 | 件数 |
|---|---|
| 削除したミラーユーザー | **314** |
| 削除した投稿 | **8,082** |
| 付随削除 | follows 2 / notifications 13 / wallets 262 / transactions 11 |
| 孤児掃除（削除投稿を参照していた行） | likes 3 / comments 2 / dislikes 1 / post_views 8 |
| 削除したテーブル | `mirror_posts` / `mirror_accounts` / `mirror_handles` |
| 結果 | **users 318 → 4**、**posts 8,094 → 9** |

### 5. 本番実測（image `ba09704e91d2`）
- `/api/mirror/sync` `/api/mirror/accounts` `/api/mirror/start` → すべて **404**（ルート消滅）
- `/` `/home` `/explore` `/wallet` `/api/trends` → すべて **200**
- Playwright + Brave（Basic 認証は `httpCredentials`、ログインは本人のログインキーで `/api/auth/login-key` → localStorage 注入）で 1440/375 × 7ルート＝**14測定すべてクリーン**: status 200 / `scrollWidth === innerWidth` / はみ出し0 / コンソールエラー0 / 画面内の「ミラー」0件
- `/home` のタイムラインは **9記事すべて `@maebahesioru`** の人間投稿。`/explore` のトレンドは残存投稿からの「ああ 3件のポスト」「テスト 2件のポスト」
- 再取り込みの監視: デプロイ＋削除の約5分後と、さらに3分後に DB を再確認 → **users 4 / posts 9 / `x_%` ユーザー 0** で不変（同期が止まっていることの実証）
- スクショ: `docs/shots/nomirror_home_1440.png`

### 6. 結果として生じた状態（要判断）
ミラー投稿が全投稿の 99.89% だったため、撤去後は**タイムラインが実質空**（人間の投稿 9 件・ユーザー 4 人）になる。X 由来のコンテンツを捨てた当然の帰結であり、バグではない。埋める手段は (a) 実ユーザーを招待する、(b) ミラーではなく手で選んだ投稿をシードする、(c) このまま静かに運営する、のいずれか。

