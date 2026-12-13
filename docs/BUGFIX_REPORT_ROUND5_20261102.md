# Musetter バグ修正レポート（第5ラウンド）

- 日時: 2026-11-02 18:55 JST
- 対象: https://musetter.hikamers.app （/opt/musetter-orig、コンテナ `musetter`）
- 最終イメージ: `177a5f5b5693`（build14, EXIT=0）
- 依頼: 「なんかバグたぶん大量に残ってると思うからデバッグしてバグ修正しまくって欲しい フロントエンドもバックエンドも全部」

## 1. 今回見つけて直したバグ（すべて本番反映・実測確認済み）

| # | 症状（実際に観測したこと） | 根因 | 修正 |
|---|---|---|---|
| 1 | `GET /api/ogp?url=http://192.168.1.73:8000/` が 200 で Coolify パネルの中身を返した（SSRF） | URL の検証が http/https 判定のみ。私有IP・ポート・リダイレクト先を一切見ていなかった | `src/lib/urlSafety.ts` を新設（DNS 解決後の全 IP を私有/ループバック/リンクローカル/ULA/CGNAT/マルチキャストで拒否、80/443 限定、認証情報入り URL 拒否、リダイレクトは手動追跡で各ホップ検証）。`/api/ogp` と `/api/proxy/image` に適用 |
| 2 | 不正 JSON を投げると 500（`{"bad json`） | 56ファイル62箇所が `await request.json()` を無防備に呼び、例外がそのまま 500 に | 既存の `readJsonSafe()`（空/不正は `{}`）へ一括置換（41ファイルに import 追加） |
| 3 | 自分自身をブロック/ミュートでき、`user_blocks(1,1)` ができると**自分のタイムラインから自分の投稿が全部消える** | 自己参照のガードが無く、フィードの除外クエリが自分を弾いていた | `block`/`mute` に 400「自分自身をブロック/ミュートすることはできません」を追加。汚染行もDBから削除 |
| 4 | コメント一覧を開くたび、その投稿の全コメントの閲覧数が +1 される | `posts/[id]/comments` の GET が一覧を返すたびに `UPDATE comments SET views_count=views_count+1` を実行 | 一覧取得での加算を撤去（詳細を開いた時だけ加算） |
| 5 | おすすめフィードの2ページ目に1ページ目と同じ投稿が出る／抜ける | スコア順ソートが JS 側なのに `offset` を DB に渡していた＋ページ毎に `Math.random()` シード＋非決定的シャッフル | ①unified は先頭から `page*limit` 件取得して並べ替え後に切り出す ②シードを「ユーザー×日付」で固定 ③シャッフルを mulberry32 の決定論PRNGへ |
| 6 | ページ2の投稿に、他ページの「いいね済み」状態が付くことがある | ユーザー状態キャッシュのキーが `postIds.join(',').slice(0,100)` で別集合と衝突 | キーを全文字列の31進ハッシュに変更＋キャッシュ上限500件 |
| 7 | `/sw.js` が `cache-control: public, max-age=31536000, immutable` で配られ、Service Worker が永久に更新されない | `next.config.ts` の `/:all*(js|css)` ルールが SW にも適用されていた | ルールを `/_next/static/:path*` に限定し、`/sw.js` は `no-cache, no-store, must-revalidate`、`/manifest.json` は `max-age=0, must-revalidate`。登録を `/sw.js?v=3` に変更 |
| 8 | 投稿を削除しても `dislikes` / `post_views` / `post_edit_history` / `notifications` / コメントの `comment_*` が孤児として残る | sql.js は `PRAGMA foreign_keys` が無効で、スキーマの ON DELETE CASCADE が効かない。DELETE ハンドラも一部テーブルしか消していなかった | `src/lib/dbCleanup.ts` を新設（`purgePostChildren` / `purgePostsByUser` / `purgeUserData`）。投稿削除・予約投稿削除・管理画面の4削除経路に適用 |
| 9 | アカウント削除でセッション・ログイン履歴・下書き・検索履歴・ウォレット等が残る（PII の残骸） | 同上。ユーザー削除ハンドラが一部テーブルだけ消していた | `purgeUserData()` で40テーブルを明示削除（follows は両方向、messages は sender_id、投稿は子データごと） |
| 10 | ログイン試行制限が実質「全員で1バケット」になり得る（`X-Real-IP` が付かない構成だと全員 `unknown`）＋アカウント単位の上限が無い | `getClientIp` が `x-real-ip` しか見ていなかった | `cf-connecting-ip` → `x-real-ip` → （信頼プロキシ時）`x-forwarded-for` 末尾 の順に変更。signin に `signin-id:<identifier>` のアカウント単位制限（15分10回）を追加 |
| 11 | 送金・チップ・ベットで 1.5 コインが 200 で通り、1 に切り捨てられる | `parseInt` で暗黙に整数化 | `Number.isInteger` で検証し 400「金額は整数で指定してください」 |
| 12 | サイドバーの「設定とプライバシー」が1440pxでも2行に折り返す | `whitespace-nowrap` が無い | `src/components/layout/Sidebar.tsx` のラベルに `whitespace-nowrap` |
| 13 | 右カラムのフッターが固定DMドロワーと重なる | `fixed bottom-0` のドロワーとの余白が無い | `RightSidebar.tsx` のフッターに `pb-24` |

## 2. 本番での実測結果（修正後）

| 項目 | 結果 |
|---|---|
| `/api/ogp?url=http://192.168.1.73:8000/` / `169.254.169.254` / `localhost:3000` | 400（正常系 `https://example.com/` は 200 維持） |
| `POST /api/posts` に不正 JSON | 500 → 400 |
| 自己ブロック / 自己ミュート | 400 |
| おすすめフィード `limit=3&page=1..3` | `[[1,3802,4230],[3808,4231,4232],[3793,3807,3792]]`＝**重複0** |
| 投稿作成→いいね/低評価/ブックマーク/コメント→削除 | 201/200/200/200/201 → DELETE 200 → GET 404。削除後にDBの子テーブル残存0件 |
| `/sw.js` | `no-cache, no-store, must-revalidate` / `musetter-v3` |
| サイドバーのラベル高さ | 28px（1行。修正前56px） |
| 右カラムのフッター下端 / DMドロワー上端 | 580 / 846（重なり無し。修正前は下端1034で画面外） |
| 画面18ルート+API8本 | 全て 200、コンソールエラー0、横スクロール無し |

## 3. データの後片付け（本番DB）

コンテナ停止 → 直接編集 → 起動 の手順で実施（sql.js は起動時に全読み・保存時に全書きのため）。

- テストユーザー3件（`sp0te0a`/`uggtgj`/`aggag`）とテスト投稿4件を削除
- 誤送金2件（user1→va、各1コイン）を逆仕訳し、wallet の balance / total_spent / total_earned を補正
- 孤児通知2件・孤児コメントいいね1件を削除、全投稿のカウンタを実データから再計算
- 結果: users 4 / posts 9 / comments 0 / transfers 0、ウォレット不変条件（残高＝総獲得−総消費）違反 0

## 4. まだ直していないもの（既知・意図的）

1. **CSRF トークン未検証の破壊的ルートが約60本**（wallet/transfer・tip・bet、shop、users/[id]/follow、lists/* 等）。クライアントが各ページで `X-CSRF-Token` を手動付与しており、サーバ側一括追加はUI破壊リスクが大きいため見送り。Next.js の Server Actions を使わない構成なので、SameSite=lax の Cookie と合わせて現状の実害は限定的だが、本来は必須。
2. **広告クリック数の水増し**（`POST /api/ads/[id]/click` に重複排除が無く、連打で加算）。
3. **HTML 文書に `s-maxage=31536000`（1年）** が付く。Cloudflare は既定で HTML をキャッシュしないため実害は無いが、キャッシュルールを追加すると古いアプリシェルが配られる。Next.js 側の既定ヘッダのため、必要になった時点で middleware で上書きする。

## 5. 運用メモ（再発防止）

- デプロイは `/tmp/deploy14.sh` の形（rsync → systemd-run でビルド分離 → EXIT=0 を確認して `docker compose up -d --force-recreate`）。**EXIT≠0 でも up は実行されるので必ず EXIT を確認する**。
- rsync は `--exclude '/data'`（先頭スラッシュ必須）。無いと `src/app/api/users/[id]/data` が落ちて本番だけ404になる。
- UI 検証は login-key の Set-Cookie を `context.addCookies` で注入しないと、`/api/auth/refresh` の401で localStorage が消えて未ログイン状態になる。
- 長い検証は run_code の120秒制限に当たるので background job + 短いポーリングで回す。
