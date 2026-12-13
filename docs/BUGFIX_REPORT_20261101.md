# Musetter バグ総点検・修正レポート（2026-11-01）

対象: https://musetter.hikamers.app （配備: debian@192.168.1.73:/opt/musetter-orig、イメージ 2f149f83ae03）
作業ツリー: /home/maebahesioru/ダウンロード/musetter_original

## 要するに

本番 55 画面 × 2 ビューポート（1440/375）＋管理画面 16 ＋ API 48 ＋ 書き込み 54 項目 ＋ 実ブラウザ UI 操作を総点検し、**12 件の実バグを修正して本番反映**した。
最大のものは「**アップロードは成功するのに画像が 404 になる**（＝アイコンも投稿画像も全部リンク切れ）」と「**時刻が全て 9 時間ズレる**」「**コメントを消す手段が無い**」。
すべて修正後、同じスイープを再実行して 0 件を確認済み。

## 修正したバグと根因

| # | 症状 | 根因 | 修正 |
|---|---|---|---|
| 1 | /api/admin/analytics が 500 | 存在しない列 `is_banned` を参照（実列は is_suspended） | 列名修正 |
| 2 | 同 500（第2弾） | コメント数を `posts.parent_id` で数えていた（列も概念も存在しない） | `SELECT COUNT(*) FROM comments` |
| 3 | /api/users/[id]/data が本番だけ 404 | 配備時の rsync 除外 `--exclude data` が SQLite 用 data/ だけでなく `src/app/api/users/[id]/data/` も落としていた | 除外を `--exclude /data` に変更 |
| 4 | アップロードは 200 なのに画像が 404 | upload は `public/uploads` に書くが、`next start` は起動時に読んだファイルしか配信しない | 保存先を `data/uploads`（永続ボリューム）へ移し、`/api/uploads/[...path]` ルートで配信。旧 `/uploads/` も互換フォールバック |
| 5 | 投稿画像が保存されない | 画像URL検証が `/uploads/` 前方一致のみで、新しいURLを弾いていた | `/api/uploads/` も許可（アバター/ヘッダーも同様） |
| 6 | 時刻が全部 9 時間ズレ（投稿「午前9:58」/コメント「約9時間前」） | DB の CURRENT_TIMESTAMP は UTC だが UI が `new Date("YYYY-MM-DD HH:mm:ss")` でローカル解釈 | 既存の `parseDbDate()`（UTC として解釈）に全面的に置換（UI 15 箇所＋サーバ 23 箇所） |
| 7 | セッションが早く切れる | sessions.expires_at も同じローカル解釈で、7日セッションが実質 6日15時間で失効 | 同上（auth/refresh・middleware も修正） |
| 8 | 投稿削除が 500 | DELETE でボディ必須（`request.json()`）で、空ボディだと例外 | ボディ省略可＋userId はトークン由来に |
| 9 | コメント/返信を消す手段が無い | API も UI も未実装 | `DELETE /api/comments/[id]`（本人/管理者、関連行と件数を掃除）＋ゴミ箱ボタン（投稿詳細・コメント詳細） |
| 10 | IDOR: ボディの userId を信じて他人として操作できる（9 ルート） | 認証はトークンなのに認可がボディ依存 | `requireSelf()` を新設して適用（403 を実測） |
| 11 | DELETE 系 19 ファイルが空ボディで 500 | `request.json()` 直呼び | `readJsonSafe()`（空/不正 JSON は {}）に置換 |
| 12 | リスト削除 500 / 存在しないユーザーをリストに追加できて一覧が空になる | ボディ必須＋実在チェックなし | userId はトークン由来、memberId は users 実在チェック（404） |
| 13 | 文字列 userId（"1"）だと 403 | `userId !== authUser.userId` の型不一致 | 8 ファイルで Number() 比較に統一（DM 送信が "1" で通ることを実測） |
| 14 | トレンドが空のまま 10 分固まる / 削除した投稿がトレンドに残る | 空結果もキャッシュしていた／投稿操作で無効化していなかった | `lib/trendsCache.ts` に分離し、空はキャッシュしない・投稿作成/削除で invalidate。24h 投稿ゼロ時に過去投稿をトレンド扱いするフォールバックも撤去 |
| 15 | ウォレットの総獲得 1,000,201 HMC（残高 147） | ミラー時代のシードで earned/spent が実取引と無関係 | 取引から再計算（全ウォレットで 残高＝総獲得−総消費 を満たすことを検証） |

## 検証（すべて本番実測）

- 画面: 55 ルート × 1440×900 / 375×812 → **status 200・横溢れ 0・壊れ画像 0・console error 0・「読み込み中」残留 0**（/tmp/sw5_*.json）
- 管理画面: 16 ルート → **全 200・例外 0**（/admin/analytics 含む）
- API 読み取り 48 本 → 45 正常。残る 3 は仕様（`/api/wallet/transactions`・`/api/wallet/ranking` はルート未定義で UI 未使用、`/api/comments/1` は該当データ無し）
- 書き込み E2E: mut2 31 項目 / mut3 23 項目 → 4xx は「削除後 404・バリデーション 400・IDOR 403・二重投票 400・存在しないユーザー 404」など**期待どおりの拒否のみ**
- UI 実ブラウザ（Brave + Playwright, ログインCookie注入）: 投稿→永続化→返信→ゴミ箱削除→通知設定トグル保存→後片付け まで **9/9 PASS、console error 0**
- 画像: UI からファイル添付→アップロード 200→投稿に image_url 保存→詳細ページで実描画（naturalWidth>0）。アバターも upload→PATCH→配信 200 を確認
- 時刻: 投稿直後に「午後7:06・2026年11月1日」、コメント「1分未満」を実測（修正前は午前/約9時間前）
- トレンド: 投稿直後に「#tag 1件のポスト」が出て、削除直後に消えることを実測

## まだ残っている既知事項

- `/api/wallet/transactions` と `/api/wallet/ranking` は**ルート自体が存在しない**（UI からは呼ばれていない）。必要なら実装、不要なら削除。
- 広告 1 件は ends_at が 2025-11-29 で期限切れ→/api/ads が [] を返すのは仕様。
- メールアドレスは pseudonymize 保存（`encrypted_<hash8>`）のため管理画面の email 列が暗号名で出るのは仕様。
- 旧URL `/uploads/...` のファイルはイメージに焼き込まれた分だけ配信される（新規は /api/uploads/...）。

## 配備手順（再現用）

1. `bash /tmp/deploy_rsync.sh`（除外: node_modules .next /data _archive_backups _history .git _shots docs .env.production）
2. `sudo -n systemd-run --unit=sikorig-buildNN --collect --property=Type=oneshot /bin/sh -c 'cd /opt/musetter-orig && docker compose build > /tmp/sikorig_buildNN.log 2>&1; echo EXIT=\$? >> ...'`
3. ログ末尾 EXIT=0 を確認 → `docker compose up -d --force-recreate`
4. DB を外部から直接書き換えた場合は **必ずコンテナ停止→編集→起動**（sql.js が起動時に全読みし saveDb() で全書きするため、稼働中にファイルを触ると上書きされる）
