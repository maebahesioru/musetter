// X(Twitter)のステータスURLからツイートIDを取り出すユーティリティ
export interface XStatusRef {
  /** ツイートID（数値文字列） */
  id: string;
  /** 正規化したURL（埋め込み先・フォールバック用） */
  url: string;
  /** 投稿本文中で実際にマッチした文字列 */
  raw: string;
}

const X_STATUS_RE =
  /https?:\/\/(?:www\.|mobile\.|m\.)?(?:x|twitter|vxtwitter|fxtwitter|fixupx|fixvx)\.com\/(?:[A-Za-z0-9_]+\/)*(?:status|statuses)\/(\d{5,25})[^\s"'<>]*/i;

/** 本文中から最初のX投稿URLを探す */
export function extractXStatus(text: string | null | undefined): XStatusRef | null {
  if (!text) return null;
  const m = text.match(X_STATUS_RE);
  if (!m) return null;
  const raw = m[0].replace(/[.,;:!?、。)\]]+$/, "");
  const id = m[1];
  return { id, url: "https://x.com/i/status/" + id, raw };
}

/** ミラー取り込み(scraper)が本文末尾に付ける「🔗 元ツイート: <url>」の目印 */
const MIRROR_MARKER_RE = /🔗\s*元ツイート[:：]?/;

/**
 * 本文がXのミラー取り込み（＝本文がツイート本文そのもの）か。
 * true のときは埋め込みカードと本文で同じ文章が二重になるため、
 * 埋め込みが成功したら本文を出さない（失敗時は本文にフォールバック）。
 */
export function isMirroredXPost(text: string | null | undefined): boolean {
  return !!text && MIRROR_MARKER_RE.test(text);
}

/** 埋め込みを出すので本文からはURLを取り除く（Xと同じ挙動） */
export function stripXStatusUrl(text: string, ref: XStatusRef | null): string {
  if (!ref) return text;
  return text
    .replace(ref.raw, "")
    .replace(/\n*\s*🔗\s*元ツイート[:：]?\s*$/u, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
