/**
 * Next.js の動的セグメント（params.tag など）は既にパーセントデコード済み。
 * その値をそのまま decodeURIComponent に渡すと、'%' を含む正当な値で
 * URIError: URI malformed が投げられ 500 になる（実測: /api/hashtags/%25/follow）。
 * 二重デコードが必要な旧リンクとの互換のため、失敗時は入力をそのまま返す。
 */
export function safeDecodeURIComponent(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
