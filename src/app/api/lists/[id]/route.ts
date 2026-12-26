import { verifyAccessToken } from "@/lib/auth";
import { deleteUploadIfUnused } from "@/lib/cleanup";
import { act, api, fail, listOf, need, ok, one, run, val } from "@/lib/open";
import { canViewUserContent } from "@/lib/privacy";
import { parseStrictId } from "@/lib/queryParams";

export const GET = api("Get list error:", async (r, p) => {
  const id = parseStrictId(p.id) ?? fail("Invalid list ID"),
    u = (await verifyAccessToken(r))?.userId ?? null,
    l =
      one(
        "SELECT l.id, l.name, l.description, l.is_private, l.cover_image_url, l.created_at, l.user_id, u.username, u.display_name, u.avatar_url, (SELECT COUNT(*) FROM list_members WHERE list_id = l.id) as member_count, (SELECT COUNT(*) FROM list_followers WHERE list_id = l.id) as follower_count FROM lists l JOIN users u ON l.user_id = u.id WHERE l.id = ?",
        id,
      ) ?? fail("List not found", 404),
    isOwner = u === l.user_id;
  need(isOwner || !l.is_private, "This list is private", 403);
  need(canViewUserContent(u, l.user_id), "List not found", 404);
  const isFollowing =
    !!u && !!val("SELECT 1 FROM list_followers WHERE list_id = ? AND user_id = ?", id, u);
  return { ...l, is_owner: isOwner, is_following: isFollowing, isOwner, isFollowing };
});

const mine = (u: number, id: number) =>
  need(
    (val("SELECT user_id FROM lists WHERE id = ?", id) ?? fail("List not found", 404)) === u,
    "Unauthorized",
    403,
  );

export const PATCH = act(
  "Update list error:",
  (u, { userId, name, description, isPrivate, coverImageUrl: cover }, { p }) => {
    const id = listOf(p),
      set: Record<string, string | number | null> = {};
    need(Number(userId) === u, "Unauthorized", 403);
    mine(u, id);
    if (name !== undefined) {
      need(typeof name === "string" && name.trim(), "Invalid name");
      set.name = name.trim().slice(0, 25);
    }
    if (description !== undefined) {
      need(description === null || typeof description === "string", "Invalid description");
      set.description = description?.trim().slice(0, 100) || null;
    }
    if (isPrivate !== undefined) {
      need(typeof isPrivate === "boolean", "isPrivate は boolean で指定してください");
      set.is_private = isPrivate ? 1 : 0;
    }
    if (cover !== undefined) {
      need(cover === null || typeof cover === "string", "coverImageUrl は文字列で指定してください");
      need(!cover || /^\/(api\/)?uploads\//.test(cover.trim()), "カバー画像のURLが不正です");
      set.cover_image_url = cover?.trim() || null;
    }
    const keys = Object.keys(set);
    need(keys.length, "No fields to update");
    run(
      `UPDATE lists SET ${keys.map((k) => k + " = ?").join(", ")} WHERE id = ?`,
      ...Object.values(set),
      id,
    );
    return ok();
  },
);

export const DELETE = act("Delete list error:", (u, { userId }, { p }) => {
  const id = listOf(p);
  need(userId === undefined || Number(userId) === u, "Unauthorized", 403);
  mine(u, id);
  const cover = val("SELECT cover_image_url FROM lists WHERE id = ?", id);
  for (const t of ["list_members", "list_followers", "list_pins"])
    run(`DELETE FROM ${t} WHERE list_id = ?`, id);
  run("DELETE FROM lists WHERE id = ?", id);
  const res = ok();
  deleteUploadIfUnused(cover);
  return res;
});
