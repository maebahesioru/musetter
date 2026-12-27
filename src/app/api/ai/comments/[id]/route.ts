import { ai, page, read, run, saveDb, type In } from "@/lib/ai";
import { deleteComment } from "@/lib/cleanup";
import { notifyMentions } from "@/lib/models/notification";

import { viewerState } from "../../viewerState";
import {
  commentInput,
  getComment,
  ownComment,
  replies,
  seeComment,
  type CommentFields,
} from "./comment";

export const GET = read(
  120,
  (u, q, id) => ({
    comment: seeComment(id, u, getComment),
    replies: replies(id, u, page(q, 200, 500, "replies_")),
    viewer_state: viewerState("comment", u, id),
  }),
  "コメント",
);

export const PATCH = ai(
  "write",
  30,
  (u, b: In<CommentFields>, id) => {
    const c = ownComment(id, u, "編集"),
      { content, image } = commentInput(b, u);
    run("UPDATE comments SET content = ? WHERE id = ?", content, id);
    if ([b.image_url, b.imageUrl, b.image_urls].some((x) => x !== undefined))
      run("UPDATE comments SET image_url = ? WHERE id = ?", image, id);
    saveDb();
    notifyMentions(content, u, c.post_id, id, [], c.content);
    return { comment: getComment(id) };
  },
  "コメント",
);

export const DELETE = ai(
  "write",
  30,
  (u, _, comment_id) => {
    deleteComment(comment_id, ownComment(comment_id, u, "削除").post_id);
    return { deleted: true, comment_id };
  },
  "コメント",
);
