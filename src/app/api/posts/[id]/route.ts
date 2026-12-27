import { deletePost } from "@/lib/cleanup";
import { getPollByPostId } from "@/lib/models/poll";
import { withQuotes } from "@/lib/models/post";
import { act, api, need, one, run, saveDb, sure } from "@/lib/open";
import { canInteractWithPost, getViewerId, stripInvisibleQuotedPosts } from "@/lib/privacy";
import { sanitizeContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { invalidateTrendsCache } from "@/lib/trends";
import { parseDbDate } from "@/lib/utils/date";

import { idOf, mine } from "./history";

export const GET = api("Get post error:", async (r, p) => {
  const id = idOf(p),
    v = await getViewerId(r);
  need(canInteractWithPost(v, id), "Post not found", 404);
  const post = sure(
    one(
      "SELECT p.id, p.content, p.image_url, p.image_alt, p.quote_post_id, p.likes_count, p.comments_count, p.views_count, p.retweets_count, p.created_at, p.is_published, u.id as user_id, u.username, u.display_name, u.avatar_url, u.is_verified, (SELECT COUNT(*) FROM bookmarks WHERE post_id = p.id) bookmarks_count FROM posts p JOIN users u ON p.user_id = u.id WHERE p.id = ?",
      id,
    ),
  );
  need(post.is_published || post.user_id === v, "Post not found", 404);
  const full = { ...post, poll: getPollByPostId(id, v) };
  return stripInvisibleQuotedPosts(v, withQuotes([full]))[0];
});

export const PUT = act(
  "Update post error:",
  (u, { userId, content }, { p }) => {
    const id = idOf(p),
      max = getMaxPostLength();
    need(Number(userId) === u, "Unauthorized", 403);
    need(typeof content === "string" && content.trim(), "content is required");
    need(content.length <= max, `本文は${max}文字以内で入力してください`);
    mine(u, id);
    const old = sure(one("SELECT content, created_at FROM posts WHERE id = ?", id));
    need(
      Date.now() - parseDbDate(old.created_at).getTime() <= 1800000,
      "投稿から30分以上経過しているため編集できません",
    );
    run("INSERT INTO post_edit_history (post_id, content) VALUES (?, ?)", id, old.content);
    run("UPDATE posts SET content = ? WHERE id = ?", sanitizeContent(content), id);
    saveDb();
    return { success: true, message: "投稿を更新しました" };
  },
  "Failed to update post",
);

export const DELETE = act(
  "Delete post error:",
  (u, { userId }, { p }) => {
    const id = idOf(p);
    need(typeof userId !== "number" || userId === u, "Unauthorized", 403);
    mine(u, id);
    deletePost(id);
    invalidateTrendsCache();
    return { success: true };
  },
  "Failed to delete post",
);
