import { overrule } from "@/lib/admin";
import { createNotification, notifyMentions } from "@/lib/models/notification";
import {
  act,
  api,
  cap,
  csrf,
  fail,
  input,
  made,
  me,
  need,
  one,
  page,
  rows,
  run,
  saveDb,
  must,
  type Params,
  type In,
  sure,
} from "@/lib/open";
import { canInteractWithComment, getViewerId, openSql } from "@/lib/privacy";
import { validateId } from "@/lib/queryParams";
import { isValidPostContent, sanitizeContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";

const idOf = (p: Params) => validateId(p.id) ?? fail("Invalid comment ID");
const FROM =
  "u.username, u.display_name, u.avatar_url FROM comment_replies cr JOIN users u ON cr.user_id = u.id WHERE cr.";

export const GET = api("Get comment replies error:", async (r, p, q) => {
  const id = idOf(p),
    viewer = await getViewerId(r);
  need(canInteractWithComment(viewer, id), "Comment not found", 404);
  return rows(
    `SELECT cr.id, cr.content, cr.image_url, cr.created_at, cr.user_id, COALESCE(cr.likes_count, 0) likes_count, ${FROM}comment_id = ? AND (COALESCE(u.is_suspended, 0) = 0 OR u.id = ${viewer ?? -1}) AND ${openSql("u", viewer)} ORDER BY cr.created_at ASC, cr.id ASC LIMIT ? OFFSET ?`,
    id,
    ...page(q, 500, 500),
  );
});

export const POST = api("Create comment reply error:", async (r, p) => {
  const id = idOf(p);
  csrf(r);
  const { userId: u } = await me(r),
    b: In<"content" | "imageUrl"> = await input(r);
  cap(`comment-reply:${u}`, 10, "返信の送信が多すぎます。しばらく待ってから再試行してください。");
  need(canInteractWithComment(u, id), "このコメントには反応できません", 403);
  need(b.content && typeof b.content === "string", "Content is required");
  const content = sanitizeContent(b.content),
    max = getMaxPostLength(),
    c = sure(one("SELECT user_id, post_id FROM comments WHERE id = ?", id));
  need(isValidPostContent(content, max), `本文は1〜${max}文字である必要があります`);
  const reply = must(
    "INSERT INTO comment_replies (comment_id, user_id, content) VALUES (?, ?, ?) RETURNING id",
    id,
    u,
    content,
  );
  saveDb();
  createNotification(c.user_id, u, "reply", c.post_id, id);
  notifyMentions(content, u, c.post_id, id, [c.user_id]);
  return made(
    one(
      `SELECT cr.id, cr.content, cr.created_at, cr.user_id, cr.likes_count, ${FROM}id = ?`,
      reply,
    ),
  );
});

export const DELETE = act("Delete comment reply error:", (u, _, { r, p }) => {
  const commentId = idOf(p),
    id =
      validateId(new URL(r.url).searchParams.get("replyId") || "") ?? fail("replyId is required"),
    reply =
      one("SELECT user_id, comment_id FROM comment_replies WHERE id = ?", id) ??
      fail("Reply not found", 404);
  need(reply.comment_id === commentId, "Reply does not belong to this comment");
  const deletedByAdmin = overrule(u, reply.user_id, "この返信を削除する権限がありません");
  run("DELETE FROM comment_replies WHERE id = ?", id);
  saveDb();
  return { success: true, id, deletedByAdmin };
});
