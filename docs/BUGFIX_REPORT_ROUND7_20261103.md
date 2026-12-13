# Musetter 復活版 バグ修正レポート 第6〜7ラウンド（2026-11-03）

対象: https://musetter.hikamers.app （配備 debian@192.168.1.73:/opt/musetter-orig、container `musetter`）
作業ツリー: /home/maebahesioru/ダウンロード/musetter_original
検証: 本番に対する playwright-core（/opt/brave-bin/brave）＋ API 直叩き＋ DB 一次証拠

---

## 1. 死にボタンの全数除去（17件 → 0件）

`<button>` を静的走査し、`onClick` / `onPointer` / `type="submit"` / `formAction` を持たない要素を全数抽出して潰した。
最終スキャン: **ボタン総数 399 / 死にボタン 0**（src/**/*.tsx）。

| 箇所 | 症状 | 修正 |
| --- | --- | --- |
| src/components/feed/PostModal.tsx | 「下書き」ボタンが onClick 無し | `handleSaveDraft`（POST /api/drafts）に接続 |
| src/components/feed/QuoteModal.tsx | 下書き・返信先・「全員が返信できます」が飾り | 下書き接続、返信先メニュー化、説明文を `<p>` に降格 |
| src/components/common/ActionButtons.tsx | 表示（view 数）が押せるのに何も起きない | 非インタラクティブな `<div aria-label="表示回数: N">` へ |
| src/app/notifications/page.tsx | 設定ボタンが2箇所とも死に | `<Link href="/settings/notifications" aria-label="通知設定を開く">` |
| src/app/post/[id]/page.tsx | 「その他」が死に | `navigator.clipboard.writeText` でリンクコピー（2秒チェック表示） |
| src/app/lists/page.tsx | 「さらに表示」が死に | `setVisibleDiscoverCount((c) => c + 3)` |
| src/components/profile/ProfileEditModal.tsx | 「拡張プロフィールを作成」「Proに切り替え」が死に | 準備中表示＋`aria-disabled="true"`（本番実測: 準備中テキスト2件／aria-disabled 2件／旧ラベル0件） |
| src/app/comment/[id]/CommentHeader.tsx / CommentActions.tsx / MessageArea.tsx | コピー・返信ボタンが死に | コピー実装、`onReply={() => replyInputRef.current?.focus()}` 配線 |

## 2. 返信できる範囲（reply_setting）が完全な偽 UI だった

- 追加: **src/lib/replySetting.ts**（`ReplySetting` 型、`REPLY_SETTING_VALUES`/`_LABELS`/`_OPTIONS`、`normalizeReplySetting()`）に PostModal/QuoteModal の重複定義を集約。
- サーバ: src/app/api/posts/route.ts が body の `replySetting` を検証し、作成後に `UPDATE posts SET reply_setting = ?` で保存（createPost は当該引数を取らないため後追い）。
- サーバ: src/app/api/posts/[id]/reply-setting/route.ts の PATCH に **CSRF 検証が無かった**ので `requireCSRF` を追加。
- クライアント: PostModal / QuoteModal が `replySetting` を送信、`role="menu"`+`role="menuitemradio"`+`aria-checked` の実メニューに。
- **一次証拠（本番 DB /opt/musetter-orig/data/app.db をコピーして読み取り）**:
  `select id, content, reply_setting, quote_post_id from posts ...` → `(8161, 'replySet_r7_1793665438993', 'mentioned', 3808)`、
  分布 `everyone 10 / following 2 / mentioned 1`。UI の選択が DB まで到達していることを確定。

## 3. 引用モーダルで投稿詳細へ飛んでしまう重大バグ

- 原因: QuoteModal は `createPortal(modalContent, document.body)`（src/components/feed/QuoteModal.tsx:494）で描画しているが、
  **React のイベントは DOM ではなく親コンポーネントツリーを伝播する**ため、PostCard の
  `<article onClick={() => router.push(`/post/${id}`)}>`（src/components/feed/PostCard/index.tsx:187）まで届き、
  モーダル内のどこをクリックしても記事詳細へ遷移していた（実測: 返信先セレクタを押した直後に `NAV …/post/8150`）。
- 修正: モーダルに `handleModalClick`（`event.stopPropagation()`）を付け、加えて PostCard 側の記事クリックで
  `target.closest('[role="dialog"],[data-no-post-nav]')` を除外する保険を追加。
- 修正後の本番実測: セレクタ押下で `menus 1 / menuitemradio 3 / dialog 1 / urlSame true`、選択でラベルが
  「返信できる範囲: フォロー中」→「メンションしたユーザー」に変化、Escape で閉じる、コンソールエラー 0。

## 4. Next.js Middleware による同一生成元チェック（CSRF の多重防御）

未対応だった「CSRF トークン検証の無い破壊的 API が約60本」への構造的対処として **src/middleware.ts** を新設。

- matcher: `/api/:path*`、GET/HEAD/OPTIONS は素通し。
- `Sec-Fetch-Site: cross-site` → 403 `Cross-site request blocked`。
- `Origin` があり許可リスト（`https://musetter.hikamers.app` / localhost / `ALLOWED_ORIGINS` 環境変数）に無い → 403 `Cross-origin request blocked`。
- `Origin` が無い非ブラウザクライアント（curl・検証スクリプト）は通す。＝ブラウザ経由の CSRF は塞ぎ、既存 API クライアントは壊さない。

## 5. 検証結果（すべて本番実測）

| 項目 | 結果 |
| --- | --- |
| 引用作成（UI→API→DB） | POST /api/posts **201**、`quote_post_id=3808`、DB の reply_setting も一致 |
| 返信先メニュー | 開く・3択・選択反映・Escape 閉じる すべて動作 |
| 死にボタン | 静的走査で 0 件（399 中） |
| 型検査 | `npx tsc --noEmit` エラー 0 |
| テスト投稿の掃除 | `_r7_` を含む投稿を機械的に検出して DELETE（残留 0） |

## 6. 残課題

1. 破壊的 API のうち **CSRF トークン検証が未実装**のもの（Middleware で緩和済みだが、トークン検証そのものは未整備）。
2. 広告クリックの水増し（同一ユーザーの重複クリック排除が無い）。
3. `GET /api/posts` のレスポンスに `reply_setting` が出てこない（保存はされているが UI から確認できない）。
4. /post/[id] 詳細画面の aria-label 整備（ActionButtons の large 版に `aria-pressed` 未適用）。

---

## 7. 第8ラウンド: Next.js 16 の proxy による同一生成元ガード（本番反映済み）

Next.js 16 では `middleware.ts` が `proxy.ts` に改名されており、両方あると
`Both middleware file ... and proxy file ... are detected` でビルドが落ちる（実際に一度 EXIT=17 で失敗）。
既存の src/proxy.ts（CSP/HSTS 等のセキュリティヘッダ付与）に検査を統合し、middleware.ts は削除した。

- 追加関数: `crossSiteGuard(request)` — `/api/` かつ破壊的メソッドのみ対象。
- `Sec-Fetch-Site: cross-site` → 403 `Cross-site request blocked`
- `Origin` が許可リスト外 → 403 `Cross-origin request blocked`
- 許可リスト: `https://musetter.hikamers.app` / localhost:3000 / `ALLOWED_ORIGINS` 環境変数

### 本番実測（curl, Basic 認証付き）

| ケース | 結果 |
| --- | --- |
| POST /api/auth/login-key（Origin 無し） | **200** |
| 同 + `Origin: https://evil.example` | **403** `Cross-origin request blocked` |
| 同 + `Sec-Fetch-Site: cross-site` | **403** `Cross-site request blocked` |
| 同 + `Origin: https://musetter.hikamers.app` | **200** |
| GET /api/posts（Origin 無し） | **200**（読み取りは素通し） |
| 実ブラウザからのポスト作成（同一起源） | **201**（UI 無破壊） |

主要 12 ルート（/ /home /explore /notifications /settings /lists /search /bookmarks /wallet /trends /login /signup）はすべて 200。
テスト投稿は作成後に削除し、`_r7_`/`_r8_` を含む残留 0 を確認。

