import { createNotification, mentions, notifyMentions } from "@/lib/models/notification";
import { rewardComment } from "@/lib/models/wallet";
import {
  act,
  api,
  did,
  limit,
  made,
  need,
  one,
  page,
  rows,
  run,
  saveDb,
  type In,
  must,
  sure,
} from "@/lib/open";
import { canInteractWithPost, getViewerId, isFollowing, openSql } from "@/lib/privacy";
import { isValidPostContent, sanitizeContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";

import { idOf } from "../history";

export const GET = api("Get comments error:", async (r, p, q) => {
  const id = idOf(p),
    v = await getViewerId(r);
  need(canInteractWithPost(v, id), "Post not found", 404);
  return rows(
    `SELECT c.id, c.content, c.image_url, c.created_at, c.user_id, COALESCE(c.likes_count, 0) likes_count, COALESCE(c.dislikes_count, 0) dislikes_count, COALESCE(c.retweets_count, 0) retweets_count, COALESCE(c.views_count, 0) views_count, u.username, u.display_name, u.avatar_url, u.is_verified FROM comments c JOIN users u ON c.user_id = u.id WHERE c.post_id = ? AND (COALESCE(u.is_suspended, 0) = 0 OR u.id = ${v ?? -1}) AND ${openSql("u", v)} ORDER BY u.is_verified DESC, c.likes_count DESC, c.created_at ASC, c.id ASC LIMIT ? OFFSET ?`,
    id,
    ...page(q, 500, 500),
  ).map((c) =>
    v
      ? {
          ...c,
          isLiked: did(v, "like", c.id, "comment"),
          isDisliked: did(v, "dislike", c.id, "comment"),
          isRetweeted: did(v, "retweet", c.id, "comment"),
          isBookmarked: did(v, "bookmark", c.id, "comment"),
        }
      : c,
  );
});

export const POST = act("Create comment error:", (u, b: In<"content">, { p }) => {
  limit(`comment:${u}`, 10, "コメントが多すぎます。しばらく待ってから再試行してください。");
  const id = idOf(p),
    only = (ok: unknown, who: string) => need(ok, `この投稿には返信できません（${who}のみ）`, 403);
  need(canInteractWithPost(u, id), "この投稿には反応できません", 403);
  need(b.content && typeof b.content === "string", "Content is required");
  const content = sanitizeContent(b.content),
    max = getMaxPostLength(),
    {
      user_id: owner,
      reply_setting: setting,
      content: text,
    } = sure(one("SELECT user_id, reply_setting, content FROM posts WHERE id = ?", id));
  need(isValidPostContent(content, max), `本文は1〜${max}文字である必要があります`);
  only(u === owner || setting !== "following" || isFollowing(u, owner), "フォロワー");
  only(
    u === owner ||
      setting !== "mentioned" ||
      mentions(text).includes(must("SELECT username FROM users WHERE id = ?", u).toLowerCase()),
    "メンションされた人",
  );
  const comment = must(
    "INSERT INTO comments (user_id, post_id, content) VALUES (?, ?, ?) RETURNING id",
    u,
    id,
    content,
  );
  run("UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?", id);
  saveDb();
  createNotification(owner, u, "comment", id, comment);
  notifyMentions(content, u, id, comment, [owner]);
  if (owner !== u) rewardComment(owner, u, id, true);
  return made(
    one(
      "SELECT c.id, c.content, c.created_at, c.user_id, u.username, u.display_name, u.avatar_url FROM comments c JOIN users u ON c.user_id = u.id WHERE c.id = ?",
      comment,
    ),
  );
});
