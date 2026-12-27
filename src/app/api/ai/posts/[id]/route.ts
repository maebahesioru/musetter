import {
  ai,
  fail,
  imageUrls,
  need,
  ownPost,
  page,
  read,
  rows,
  run,
  saveDb,
  seePost,
  text,
  val,
  withBadges,
  type In,
  sure,
  type Cols,
} from "@/lib/ai";
import { logAudit } from "@/lib/audit";
import { authClientIp } from "@/lib/authClientIp";
import { deletePost } from "@/lib/cleanup";
import { notifyMentions } from "@/lib/models/notification";
import { getPollByPostId } from "@/lib/models/poll";
import { getPostById } from "@/lib/models/post";
import { effectivePostLength, mediaLimit } from "@/lib/models/shop";
import { stripInvisibleQuotedPosts, visibleAuthorSql } from "@/lib/privacy";
import { isValidPostContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { invalidateTrendsCache } from "@/lib/trends";

import { viewerState } from "../../viewerState";

export const GET = read(
  120,
  (u, q, id) => {
    seePost(id, u);
    const post = getPostById(id) ?? fail("投稿が見つかりません", 404),
      [limit, offset] = page(q, 200, 500, "replies_"),
      mine = [
        ["like", "liked"],
        ["dislike", "disliked"],
        ["retweet", "reposted"],
        ["bookmark", "bookmarked"],
      ].map(
        ([t, f]) =>
          `EXISTS(SELECT 1 FROM comment_${t}s x WHERE x.user_id = ?1 AND x.comment_id = c.id) AS is_${f}`,
      );
    return {
      post: withBadges(stripInvisibleQuotedPosts(u, [post]))[0],
      replies: rows(
        `SELECT c.id, c.content, c.image_url, c.created_at, c.user_id, c.likes_count, c.dislikes_count, c.retweets_count, c.views_count, u.username, u.display_name, u.avatar_url, u.is_verified, ${mine.join()} FROM comments c JOIN users u ON c.user_id = u.id WHERE c.post_id = ?2 AND ${visibleAuthorSql("u", u)} ORDER BY c.created_at ASC, c.id ASC LIMIT ?3 OFFSET ?4`,
        u,
        id,
        limit,
        offset,
      ),
      replies_limit: limit,
      replies_offset: offset,
      poll: getPollByPostId(id, u),
      viewer_state: viewerState("post", u, id),
    };
  },
  "投稿",
);

export const PATCH = ai(
  "write",
  30,
  (u, b: In<"content" | "image_url" | "image_urls" | "image_alt">, id) => {
    const post = ownPost(id, u, "自分の投稿だけ編集できます"),
      set: Partial<Cols<"posts", "content" | "image_url" | "image_alt">> = {},
      edited = typeof b.content === "string",
      content = text(b.content);
    if (edited) {
      need(
        isValidPostContent(content, effectivePostLength(u, getMaxPostLength())),
        "content が不正です",
      );
      set.content = content;
    }
    if ("image_url" in b || "image_urls" in b) set.image_url = imageUrls(b, mediaLimit(u)) || null;
    if (typeof b.image_alt === "string") set.image_alt = b.image_alt.slice(0, 1000) || null;
    const keys = Object.keys(set);
    need(keys.length, "更新する項目がありません");
    if (edited)
      run("INSERT INTO post_edit_history (post_id, content) VALUES (?, ?)", id, post.content);
    run(
      `UPDATE posts SET ${keys.map((k) => k + " = ?").join(", ")} WHERE id = ?`,
      ...Object.values(set),
      id,
    );
    saveDb();
    if (edited && post.is_published !== 0)
      notifyMentions(content, u, id, undefined, [], post.content);
    invalidateTrendsCache();
    return { post: withBadges([sure(getPostById(id))])[0] };
  },
  "投稿",
);

export const DELETE = ai(
  "write",
  30,
  (u, _, post_id, { auth: { viaViewSession }, r }) => {
    need(
      val("SELECT 1 FROM posts WHERE id = ? AND user_id = ?", post_id, u),
      "投稿が見つからないか、自分の投稿ではありません",
      404,
    );
    deletePost(post_id);
    invalidateTrendsCache();
    if (viaViewSession)
      logAudit("HUMAN_POST_DELETE", {
        userId: u,
        ipAddress: authClientIp(r),
        userAgent: r.headers.get("user-agent"),
        details: `post_id=${post_id}`,
      });
    return { deleted: true, post_id, deleted_by: viaViewSession ? "human" : "ai" };
  },
  "投稿",
);
