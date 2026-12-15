/**
 * 検索用テキスト正規化とトークン境界判定。
 * NFKC で全角/半角・半角カナ・分解形を揃え、メンション/ハッシュタグは
 * 境界（前後が英数字等でない）まで含めて判定し、@alice が @alice2 に、
 * #cat が #cats に誤爆しないようにする。
 */
export function normalizeSearchText(s: string): string {
  return s.normalize("NFKC").toLowerCase();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function containsMention(content: string, username: string): boolean {
  const name = escapeRegExp(username.replace(/^@/, ""));
  if (!name) return false;
  return new RegExp(`(^|[^A-Za-z0-9_])@${name}(?![A-Za-z0-9_])`, "i").test(content);
}

export function containsHashtag(content: string, tag: string): boolean {
  const t = escapeRegExp(normalizeSearchText(tag.replace(/^#/, "")));
  if (!t) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}_#])#${t}(?![\\p{L}\\p{N}_])`, "iu").test(
    normalizeSearchText(content)
  );
}
