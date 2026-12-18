// トップレベルの固定ルート名。
//
// src/app/[username]/page.tsx は動的セグメントなので、存在しないパス
// （/trends, /premium, /analytics など）もここにマッチしてしまい、
// 「ユーザーが見つかりません」を 200 で返すソフト404になっていた。
// 予約語はプロフィールとして扱わず notFound() に流す。

export const RESERVED_PATHS: ReadonlySet<string> = new Set([
  'admin', 'ads', 'api', 'apple-icon.png', 'bookmarks', 'comment', 'contact',
  'cookies', 'download', 'embed', 'explore', 'hashtag', 'help', 'home', 'i',
  'icon.png', 'lists', 'maintenance', 'messages', 'notifications', 'post',
  'privacy', 'search', 'setlog', 'settings', 'shop', 'terms', 'wallet', 'coins',
  // 未実装だが外部リンク・ブックマークから叩かれる名前
  'trends', 'premium', 'analytics', 'login', 'signup', 'register', 'compose',
  'about', 'status', 'jobs', 'faq', 'support', 'verify', 'reset-password',
  'recover', 'invite', 'developers', 'downloads', 'tos', 'guidelines',
]);

/** 予約済みのパス名か（大文字小文字は区別しない） */
export function isReservedPath(name: string): boolean {
  return RESERVED_PATHS.has(name.toLowerCase());
}

