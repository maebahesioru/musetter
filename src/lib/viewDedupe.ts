import { createDedupeWindow } from "@/lib/dedupeWindow";

// 投稿閲覧数の重複排除の共有窓。
// 詳細GET（src/app/api/posts/[id]/route.ts）とフィード印象POST
// （src/app/api/posts/views/route.ts）が同じインスタンスを使わないと、
// 窓が二重になり同一閲覧者が両経路で二重に数えられてしまう。
// 窓は従来のフィード側（6時間）に統一する。
export const isDuplicatePostView = createDedupeWindow(6 * 60 * 60 * 1000, 20000);

/** ログイン時はユーザー単位、未ログイン時はIP単位で重複を判定するキー。 */
export function postViewKey(viewerId: number | null, ip: string, postId: number): string {
  return viewerId !== null ? `u${viewerId}:${postId}` : `ip${ip}:${postId}`;
}
