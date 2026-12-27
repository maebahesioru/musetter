import type { NextRequest } from "next/server";

import { getDb, need, one, rows, val } from "./db";
import { VIEW_SESSION_COOKIE, resolveViewSession, resolveViewSessionValue } from "./viewSession";

const viewer = async (
  auth: (m: typeof import("./auth")) => Promise<{ userId: number } | null>,
  view: () => { userId: number } | null,
): Promise<number | null> => {
  await getDb();
  try {
    return (await auth(await import("./auth")))?.userId || view()?.userId || null;
  } catch {
    return null;
  }
};
export const getViewerId = (r: NextRequest) =>
  viewer(
    (m) => m.verifyAccessToken(r),
    () => resolveViewSession(r),
  );
export const getViewerIdFromCookies = async () => {
  const jar = await (await import("next/headers")).cookies(),
    get = (k: string) => jar.get(k)?.value ?? null;
  return viewer(
    (m) => m.verifyAccessTokenValue(get("accessToken")),
    () => resolveViewSessionValue(get(VIEW_SESSION_COOKIE)),
  );
};

const flag = (column: string) => (u: number) =>
  val(`SELECT ${column} FROM users WHERE id = ?`, u) === 1;
export const isPrivateUser = flag("is_private");
export const isSuspendedUser = flag("is_suspended");
export const isFollowing = (a: number, b: number) =>
  !!val("SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?", a, b);
export const isBlockedBetween = (a: number | null, b: number) =>
  !!a &&
  !!val(
    "SELECT 1 FROM user_blocks WHERE (user_id = ?1 AND blocked_user_id = ?2) OR (user_id = ?2 AND blocked_user_id = ?1) LIMIT 1",
    a,
    b,
  );
export const pairs = (ids: number[]) => {
  for (const [i, a] of ids.entries())
    for (const b of ids.slice(i + 1))
      need(
        !isBlockedBetween(a, b),
        "ブロック関係にあるユーザー同士は同じグループに追加できません",
        403,
      );
};
export const canViewUserContent = (v: number | null, u: number) =>
  v === u ||
  (!isSuspendedUser(u) &&
    !isBlockedBetween(v, u) &&
    (!isPrivateUser(u) || (!!v && isFollowing(v, u))));
export const canInteractWithPost = (v: number | null, id: number) => {
  const p = one("SELECT user_id, is_published FROM posts WHERE id = ?", id);
  return !!p && (p.is_published !== 0 || p.user_id === v) && canViewUserContent(v, p.user_id);
};
export const canInteractWithComment = (v: number | null, id: number) => {
  const c = one("SELECT post_id, user_id FROM comments WHERE id = ?", id);
  return !!c && canViewUserContent(v, c.user_id) && canInteractWithPost(v, c.post_id);
};
export const seeList = (id: number, u: number) => {
  const l = one("SELECT user_id, is_private FROM lists WHERE id = ?", id);
  need(
    l && (l.user_id === u || (l.is_private !== 1 && canViewUserContent(u, l.user_id))),
    "リストが見つかりません",
    404,
  );
};
type Quoting = { id?: number; quoted_post?: { id: number } | null };
export const stripInvisibleQuotedPosts = <T extends Quoting>(v: number | null, posts: T[]) => {
  for (const p of posts as Quoting[])
    if (p.quoted_post && !canInteractWithPost(v, p.quoted_post.id)) p.quoted_post = null;
  return posts;
};
export const getBlockRelatedUserIds = (v: number) =>
  rows(
    "SELECT CASE WHEN user_id = ?1 THEN blocked_user_id ELSE user_id END AS id FROM user_blocks WHERE user_id = ?1 OR blocked_user_id = ?1",
    v,
  ).map((r) => r.id);

const visible = (also: string) => (u: string, v: number | null) =>
  `(${u}.id = ${v ?? -1} OR (COALESCE(${u}.is_suspended, 0) = 0 AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ${v ?? -1} AND b.blocked_user_id = ${u}.id) OR (b.user_id = ${u}.id AND b.blocked_user_id = ${v ?? -1}))${also.replace(/@/g, u).replace(/#/g, String(v ?? -1))}))`;
const MUTE =
    " AND NOT EXISTS (SELECT 1 FROM user_mutes m WHERE m.user_id = # AND m.muted_user_id = @.id)",
  OPEN =
    " AND (COALESCE(@.is_private, 0) = 0 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = # AND f.following_id = @.id))";
export const visibleUserListSql = visible(MUTE);
export const visibleAuthorSql = visible(MUTE + OPEN);
export const openSql = (u: string, v: number | null) =>
  `(COALESCE(${u}.is_private, 0) = 0 OR ${u}.id = ${v ?? -1} OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ${v ?? -1} AND f.following_id = ${u}.id)) AND ${u}.id NOT IN (${getBlockRelatedUserIds(v ?? 0).join()})`;
export const visiblePostSql = (p: string, u: string, v: number) =>
  `((${p}.is_published = 1 OR ${p}.is_published IS NULL OR ${p}.user_id = ${v}) AND ${visibleAuthorSql(u, v)})`;

export const dmBlockReason = (a: number, b: number) => {
  if (a === b) return null;
  if (isSuspendedUser(b)) return "このユーザーにはDMできません";
  if (isBlockedBetween(a, b)) return "ブロック関係のためDMできません";
  const setting = val("SELECT dm_setting FROM users WHERE id = ?", b);
  return setting === "none"
    ? "相手はDMを受け付けていません"
    : setting === "following" && !isFollowing(b, a)
      ? "相手はフォロー中のMuseからのDMのみ受け付けています"
      : null;
};
