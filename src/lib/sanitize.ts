// XSS対策のためのサニタイズユーティリティ

// HTMLエスケープ
export function escapeHtml(str: string): string {
  const htmlEscapes: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#x27;",
    "/": "&#x2F;",
    "`": "&#x60;",
  };
  return str.replace(/[&<>"'/`]/g, (char) => htmlEscapes[char]);
}

// 投稿内容のサニタイズ（基本的なHTMLタグを除去）
export function sanitizeContent(content: string): string {
  // 非文字列（オブジェクト・配列など）で呼ばれても例外にしない（呼び出し側の500を防ぐ）
  if (typeof content !== "string") return "";
  // HTMLタグを除去
  let sanitized = content
    .replace(/<[^>]*>/g, "")
    // scriptタグの内容も除去
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    // イベントハンドラを除去
    .replace(/on\w+\s*=\s*["'][^"']*["']/gi, "")
    // javascript: URLを除去
    .replace(/javascript:/gi, "")
    // data: URLを除去（画像以外）
    .replace(/data:(?!image\/)[^;]+;/gi, "")
    // 制御文字・bidi制御・不可視文字を除去（改行・タブと絵文字結合用ZWJ U+200Dは保持）
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, "")
    .trim();
  
  return sanitized;
}

// URLのサニタイズ

// ユーザー名のバリデーション（英数字とアンダースコアのみ）
export function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9_]{1,20}$/.test(username);
}

// メールアドレスのバリデーション
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email) && email.length <= 254;
}

// 表示名のバリデーション
// bidi 制御文字（RLO/LRO 等）と不可視文字は、他人の名前を視覚的に偽装できるため禁止する。
// U+200D (ZWJ) は絵文字の結合に必要なため許可する。
const DISPLAY_NAME_FORBIDDEN = /[\u0000-\u001F\u007F\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/;

export function isValidDisplayName(displayName: string): boolean {
  if (typeof displayName !== "string") return false;
  // 空白のみ・不可視文字のみの名前は表示が空になるため禁止
  if (displayName.trim().length === 0) return false;
  if (displayName.length > 50) return false;
  return !DISPLAY_NAME_FORBIDDEN.test(displayName);
}

// URLのバリデーション
export function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol);
  } catch {
    return false;
  }
}

// 投稿内容の長さチェック
export const DEFAULT_MAX_POST_LENGTH = 280;

// 書記素クラスタ単位の文字数（絵文字・結合文字を1文字として数える）
export function graphemeLength(text: string): number {
  try {
    const seg = new Intl.Segmenter("ja", { granularity: "grapheme" });
    let n = 0;
    for (const _ of seg.segment(text)) n++;
    return n;
  } catch {
    return [...text].length;
  }
}

export function isValidPostContent(
  content: string,
  maxLength: number = DEFAULT_MAX_POST_LENGTH
): boolean {
  const trimmed = content.trim();
  const limit =
    Number.isFinite(maxLength) && maxLength > 0
      ? Math.floor(maxLength)
      : DEFAULT_MAX_POST_LENGTH;
  const len = graphemeLength(trimmed); return len >= 1 && len <= limit;
}
