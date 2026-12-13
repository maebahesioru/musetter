# Sikotter「いいとこ取り」監査 — 16サービス × 実装状況（2026-11-01）

対象: /home/maebahesioru/ダウンロード/sikotter_original（本番 https://sikotter.hikamers.app）
方法: 各サービスの看板機能を一次情報（公式サイト・告知note・公式X）で確定 → Sikotter 側は src 配下の実コードと実APIで有無を確認。

## 要するに

- 16サービスの看板機能 44項目のうち、**Sikotterに入っているのは 9項目（20%）**、部分実装 1、未実装 34。
- 入っているのは「X風3カラム」「トレンド件数」「PWA」「テーマ切替」「検証バッジ」「動画投稿」「リスト」「投票」「閲覧数から本人除外」。
- **未実装が集中している層は3つ**: ①匿名・エフェメラル系（Saypip/Pomate/noftha）②AI・リアルタイム系（Zetter/あめ→はれ/Kleismic）③連合・双方向エコシステム系（Misskey/Bluesky/Karotter/ヤジュッター/唐澤）。
- 逆に、これら16サービスが持っていない**Sikotter固有の強み**（ヒカマコイン経済、良くないね、予約投稿、下書き、編集履歴、ブックマークフォルダ、2FA、複数アカウント切替、管理画面）は既に動いている。
- 原作が告知していた「実績」だけは**テーブルもコードも無く未実装**（下記）。

## 対応表（◎実装済 / △近似 / ✗未実装）

| # | サービス | 看板機能（一次情報） | 状態 | Sikotter 側の根拠 |
|---|---|---|---|---|
| 1 | owa | ミュート・ブロックで「見ない自由」を担保 | ◎ | `user_mutes`/`user_blocks`、`/settings/privacy/muted`・`/blocked`、`/api/users/[id]/mute` |
| 2 | owa | キーワード／ワードフィルタ | ✗ | `muted_words`・`mutedKeywords` の grep 0件。ミュートはユーザー単位のみ |
| 3 | north | X風3カラム（左ナビ／中央TL／右レール） | ◎ | `components/layout/AppShell.tsx` |
| 4 | north | トレンドに「N件のポスト」 | ◎ | `src/app/api/trends/route.ts:85` `posts: `${count}件のポスト`` |
| 5 | north | PWA（manifest / Service Worker / standalone） | ◎ | `public/manifest.json`、`public/sw.js`、`layout.tsx` の登録スクリプト |
| 6 | north | 3テーマ（dim/dark/light） | ◎ | `app/settings/accessibility/display/page.tsx:30` `type Theme = "light" \| "dim" \| "dark"` |
| 7 | Saypip | 匿名デフォルト（名前を出さずに投稿） | ✗ | 登録は `@username`＋表示名が必須（`AuthModal.tsx` の SignupForm）。匿名フラグの列が無い |
| 8 | Saypip | 投稿が1週間でアーカイブされ本人＋友達以外に見えなくなる | ✗ | `posts` に `expires_at` が無い。投稿は永続 |
| 9 | Saypip | 「数は不要」＝フォロワー数などを前面に出さない | ✗ | プロフィール・投稿にフォロワー/いいね数を常時表示 |
| 10 | Misskey | 絵文字リアクション（いいね以外の反応） | ✗ | `reaction` の実装は DM のみ（`message_reactions`、`/api/messages/[id]/reactions`）。投稿は like/dislike |
| 11 | Misskey | MFM（Markup For Misskey） | ✗ | 該当実装なし。本文はプレーンテキスト＋URL/ハッシュタグ展開 |
| 12 | Misskey | ドライブ（アップロードファイルの管理画面） | ✗ | アップロードは投稿・アバター単位の単発。`/settings/resources` は外部リソース案内でドライブではない |
| 13 | Misskey | デッキUI（カラム自由配置） | ✗ | 固定3カラムのみ |
| 14 | Misskey | アンテナ／チャンネル | ✗ | 該当テーブル・ルートなし（`lists` が近いが別物） |
| 15 | Misskey | ActivityPub 連合（他サーバーと接続） | ✗ | `activitypub`/`webfinger` の grep 0件。単一インスタンス |
| 16 | Truth Social | 検証バッジ | ◎ | `user_verifications`、`is_verified`、`blue_badge`（`/api/shop`） |
| 17 | Truth Social | 動画投稿 | ◎ | `components/common/MediaDisplay.tsx:43` の `<video>`、`/api/upload` が `video/mp4` を受理 |
| 18 | Truth Social | 広告なし路線 | ✗ | `/ads`・`ads` テーブルで広告配信（原作の収益機能なので意図的に非採用） |
| 19 | Karotter | コミュニティ（話題ごとの集まり） | ✗ | `lists` で近似できるが、参加型コミュニティの概念は無い |
| 20 | Karotter | 音声スペース | ✗ | `getUserMedia`/`RTCPeerConnection` の grep 0件 |
| 21 | Karotter | ストーリー（24h消える・音楽付き） | ✗ | 該当実装なし |
| 22 | Karotter | 公開API＋botガイドライン | ✗ | 外部向けAPIキー発行・ドキュメントなし。存在するのは管理用 `/api/admin/*` のみ |
| 23 | YAJU&Uコメ欄 | 動画のコメント欄を会話の場として使う | ✗ | `/api/xembed` は X 投稿の埋め込み取得のみ。YouTube 動画＋コメント連携は無い |
| 24 | Bluesky | リスト | ◎ | `lists`/`list_members`/`list_pins`、`/lists`・`/api/lists/*` |
| 25 | Bluesky | カスタムフィード（条件を保存してTL化） | ✗ | `custom feed`/`FeedConfig` の grep 0件。TLは ホーム／フォロー／トレンド固定 |
| 26 | Bluesky | スターターパック（まとめてフォロー） | ✗ | 該当実装なし（`/api/users/recommended` はあるが一括フォローUIは無い） |
| 27 | Bluesky | ラベル（モデレーションのラベリング） | ✗ | 該当実装なし |
| 28 | Bluesky | 鍵アカ（承認制で閲覧制限） | ✗ | `follow_requests` テーブルはあるが、投稿の閲覧制限は未実装（誰でも閲覧可） |
| 29 | Zetter | AIキャラとの会話 | ✗ | `openai`/`gemini`/`\bai\b` の grep 0件 |
| 30 | Zetter | 自作AIキャラ作成（Studio） | ✗ | 同上 |
| 31 | あめ→はれ | 感情別の2種類タイムライン（あめ／はれ） | ✗ | `/home` は単一TL。切替軸は「おすすめ/フォロー」のみ |
| 32 | あめ→はれ | 攻撃的投稿をAIが検知して書き直し提案 | ✗ | AI連携ゼロ。投稿前バリデーションは文字数・空文字のみ |
| 33 | Pomate | 半匿名（匿名／アカウント名を投稿ごとに切替） | ✗ | 投稿に匿名フラグが無い |
| 34 | Pomate | 掲示板×SNSのトピック型コミュニティ | ✗ | ハッシュタグはあるが、スレッド型の板・トピック参加は無い |
| 35 | Kleismic | タイピング中の投稿をリアルタイム共有・リプレイ | ✗ | `typing` の grep 0件。WebSocket/SSE 常時接続も無い |
| 36 | Kleismic | 見ている画面をプロフィールに配信 | ✗ | 該当実装なし |
| 37 | ヤジュッター | YouTubeコメントをTL・トレンド・検索で読む | ✗ | `trends` は自サイト投稿の集計のみ。外部コメント取り込みなし |
| 38 | 唐澤貴洋SNS | 投票 | ◎ | `polls`/`poll_options`/`poll_votes`、`/api/posts/[id]/poll`（再投票400） |
| 39 | 唐澤貴洋SNS | グループ | ✗ | `lists` が機能的に近いが、グループ投稿・グループTLは無い |
| 40 | 唐澤貴洋SNS | 多言語UI（8言語） | ✗ | `next-intl`/`useTranslations`/`dictionaries` の grep 0件。日本語ハードコード |
| 41 | noftha | モノクロ（白黒）固定UI | △ | `dark`/`dim` は近いが、彩度を落とす専用テーマは無い（`#15202b` の青が残る） |
| 42 | noftha | 新規ユーザーの若葉マーク | ✗ | 該当実装なし（`created_at` は保持しているので表示だけの話） |
| 43 | noftha | 閲覧数カウントから投稿者自身を除外 | ◎ | `app/api/posts/[id]/views/users/route.ts` — 投稿者本人なら記録せず return、同一ユーザーは1時間1回まで |
| 44 | noftha | DrawPhone（お絵かき伝言ゲーム） | ✗ | 該当実装なし |

## 集計

| 区分 | 件数 | 比率 |
|---|---|---|
| ◎ 実装済み | 9 | 20% |
| △ 近似のみ | 1 | 2% |
| ✗ 未実装 | 34 | 77% |
| 合計 | 44 | 100% |

サービス単位で見ると、**Sikotterが「ほぼ同じ」と言えるのは north だけ**（4/4）。owa 2/2中1、Truth Social 3中2、Bluesky 5中1、唐澤 3中1、noftha 4中1、Misskey 6中0、Saypip 3中0、Karotter 4中0。

## Sikotter が持っていて、この16社が持っていないもの

- 投稿経済: 投げ銭（tip）／ベット／送金（transfer）／ハンドル名売買（handle_listings）／デイリーボーナス
- 「良くないね」（dislike）と dislike 一覧
- 予約投稿・下書き・編集履歴・投稿アナリティクス
- ブックマークフォルダ・検索履歴・プロフィール閲覧者一覧
- 2FA（TOTP）・リカバリーコード・ログイン履歴・セッション管理・ログインキー
- 複数アカウント切替（`Sidebar.tsx`/`MobileDrawer.tsx` の `switchAccount`）
- 管理画面15本（通報・広告・お知らせ・コイン・ファイル・バックアップ・移行ツール）

## 原作機能の欠落

- 2025-11-27 の告知にあった**「実績」**が、テーブル・API・UI のどこにも無い（`achievement` の grep 0件）。原作の約束として唯一未回収の項目。
- それ以外の告知済み機能（Discord/Xログイン→取引所型ログインに置換、経済、ハンドル売買、良くないね、アカウント切替、ID変更）は実装済み。

## 入れる価値とコスト（提案）

**A. 軽い（既存テーブルの延長・1〜2時間）**
1. 投稿の絵文字リアクション — `message_reactions` の実装を `post_reactions` に流用。Misskey の看板機能で、いいね/良くないねの二択を壊さず追加できる
2. キーワードミュート — `user_mutes` に `muted_words` を追加し、TLクエリで除外。owa の「見ない自由」の本体
3. 若葉マーク＋モノクロテーマ — `created_at` 判定とCSS変数1セット。noftha の2機能がほぼ同時に埋まる
4. 投稿のエフェメラル化（`expires_at`）— Saypip の1週間アーカイブ。列追加＋取得時のフィルタで済む

**B. 中（半日）**
5. 半匿名（投稿単位の匿名フラグ）— Pomate の中核。表示名を「匿名」に差し替えるだけだが、通報・モデレーションとの整合が要る
6. カスタムフィード（条件保存）— Bluesky。`lists` の隣に保存クエリを持たせる形
7. 英語UI — 唐澤の多言語UIの最小版。`next-intl` 導入は全ページ改修になるので、まず LP と設定画面だけ

**C. 重い（見送り推奨）**
8. 音声スペース（Karotter）— WebRTC の SFU か P2P メッシュ、サーバー要件が跳ね上がる
9. AI書き直し（あめ→はれ）— 外部LLM APIの費用とレイテンシ、荒らし耐性の設計が別途必要
10. タイピング中リアルタイム共有（Kleismic）— 常時WebSocket接続。現行のsql.js（起動時全読み・全書き）と相性が悪い
11. ActivityPub 連合（Misskey）— 単一インスタンス前提の設計を作り直すことになる

**推奨**: まず A の4件を1セットで入れる。理由は、(a) 全部が既存テーブルとUIの延長で原作の経済圏と衝突しない、(b) 44項目中7項目が一気に埋まる、(c) どれも本番DBの移行が列追加だけで済む。

## 未確認・判定不能

- **root**: https://root.chat/ は HTTP 200 だが本文114バイトの空シェルで、タイトルも description も無い。検索でも同定できず、機能を判定できない（推測で埋めていない）。
- **owa の本質**は「表現規制の緩さ」という**運営方針**で、コードで測れる機能ではない。規約文面と運営会社（コレダスタジオ）は確認済みだが、Sikotter 側の比較は「規約をどう書くか」の話になり、機能監査の対象外とした。
- **Kleismic の画面配信**は、トップが JS シェル（2917バイト）のため実機で挙動を確認できていない。告知文の記述に基づく判定。
- **YAJU&U コメ欄**は機能ではなく文化（YouTubeのコメント欄を SNS 代わりに使う）なので、「動画コメント連携の有無」に読み替えて判定した。
