import { ai, fail, made, must, need, num, one, page, read, saveDb, type In } from "@/lib/ai";
import { deleteUploadIfUnused } from "@/lib/cleanup";
import { createNotification, notifyMentions } from "@/lib/models/notification";
import { canInteractWithComment } from "@/lib/privacy";

import { commentInput, rawComment, replies, seeComment, type CommentFields } from "../comment";

export const GET = read(
  120,
  (u, q, id) => {
    seeComment(id, u, rawComment);
    return { replies: replies(id, u, page(q, 500, 500)) };
  },
  "コメント",
);

export const POST = ai(
  "post",
  20,
  (user_id, b: In<CommentFields>, comment_id, { auth: { username } }) => {
    const c = rawComment(comment_id);
    need(canInteractWithComment(user_id, comment_id), "このコメントには返信できません", 403);
    const { content, image: image_url } = commentInput(b, user_id);
    const id = must(
      "INSERT INTO comment_replies (comment_id, user_id, content, image_url) VALUES (?, ?, ?, ?) RETURNING id",
      comment_id,
      user_id,
      content,
      image_url,
    );
    saveDb();
    if (c.user_id !== user_id)
      createNotification(c.user_id, user_id, "reply", c.post_id, comment_id);
    notifyMentions(content, user_id, c.post_id, comment_id, [c.user_id]);
    return made({ reply: { id, comment_id, user_id, username, content, image_url } });
  },
  "コメント",
);

export const DELETE = ai(
  "write",
  30,
  (u, b: In<"reply_id">, id) => {
    const reply_id = num(b.reply_id);
    need(reply_id, "reply_id が必要です");
    const { image_url } =
      one(
        "DELETE FROM comment_replies WHERE id = ? AND comment_id = ? AND user_id = ? RETURNING image_url",
        reply_id,
        id,
        u,
      ) ?? fail("返信が見つからないか、自分の返信ではありません", 404);
    saveDb();
    deleteUploadIfUnused(image_url);
    return { deleted: true, reply_id };
  },
  "コメント",
);
