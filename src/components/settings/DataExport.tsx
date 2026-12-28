import { Download } from "lucide-react";

// 自助エクスポートへの導線（設定画面）。閲覧ログイン中なら自分のデータを
// JSON ファイルでダウンロードできる。実体は GET /api/ai/me/data?download=1
// （閲覧セッション／AIトークンのどちらでも自分の分だけ取得できる）。
export function DataExport() {
  return (
    <section className="border-b border-border px-4 py-4" aria-label="データエクスポート">
      <div className="flex items-center gap-4">
        <Download className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">自分のデータをダウンロード（エクスポート）</p>
          <p className="text-sm text-muted-foreground">
            閲覧ログイン中のアカウントのプロフィール・投稿・返信・いいね・フォロー／フォロワー・ブックマーク・下書き・送信DM・ウォレット履歴を、JSONファイルでまとめてダウンロードできます（各区分最大1,000件）。トークンの値は含まれません。取得できるのは自分の分だけです。
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Download a JSON export of your own profile, posts, replies, likes, follows, bookmarks,
            drafts, sent DMs and wallet history (view login required; up to 1,000 entries per
            section; token values are never included).
          </p>
        </div>
      </div>
      <a
        href="/api/ai/me/data?download=1"
        download
        className="mt-3 inline-block rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90"
      >
        エクスポートをダウンロード
      </a>
    </section>
  );
}
