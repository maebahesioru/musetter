import {
  ai,
  fail,
  in3Years,
  need,
  num,
  POST_SELECT,
  run,
  saveDb,
  text,
  val,
  type In,
  rows,
} from "@/lib/ai";
import { publishDueScheduledPosts } from "@/lib/models/post";
import { effectivePostLength } from "@/lib/models/shop";
import { isValidPostContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { parseClientDateTime } from "@/lib/utils/date";

import { deleteOwned, listOwned } from "../owned";

const WAITING = "is_published = 0 AND scheduled_at IS NOT NULL";

export const GET = listOwned("scheduled", 1000, 1000, (u, ...page) =>
  rows(
    `SELECT ${POST_SELECT} FROM posts p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? AND ${WAITING} ORDER BY p.scheduled_at ASC, p.id ASC LIMIT ? OFFSET ?`,
    u,
    ...page,
  ),
);

export const PATCH = ai(
  "write",
  30,
  (u, b: In<"id" | "content" | "scheduled_at" | "publish_now">) => {
    const id = num(b.id) || fail("id が必要です"),
      old =
        val(`SELECT content FROM posts WHERE id = ? AND user_id = ? AND ${WAITING}`, id, u) ??
        fail("予約投稿が見つかりません", 404),
      content_edited = typeof b.content === "string",
      content = text(b.content);
    need(
      !content_edited || isValidPostContent(content, effectivePostLength(u, getMaxPostLength())),
      "content が不正です",
    );
    const at =
      b.scheduled_at !== undefined &&
      ((typeof b.scheduled_at === "string" && parseClientDateTime(b.scheduled_at)) ||
        fail(
          "scheduled_at は未来のISO日時で指定してください（タイムゾーン無指定は日本時間として解釈）",
        ));
    if (at) {
      need(
        at.getTime() > Date.now(),
        "scheduled_at は未来のISO日時で指定してください（タイムゾーン無指定は日本時間として解釈）",
      );
      need(at <= in3Years(), "予約は最大3年先までです");
    }
    need(
      content_edited || at || b.publish_now === true,
      "scheduled_at / content / publish_now のいずれかが必要です",
    );
    if (content_edited) {
      run("INSERT INTO post_edit_history (post_id, content) VALUES (?, ?)", id, old);
      run("UPDATE posts SET content = ? WHERE id = ?", content, id);
    }
    if (b.publish_now === true) {
      run("UPDATE posts SET scheduled_at = datetime('now', '-1 minute') WHERE id = ?", id);
      saveDb();
      return { published: publishDueScheduledPosts().includes(id), post_id: id, content_edited };
    }
    const scheduled_at = at ? at.toISOString() : undefined;
    if (scheduled_at) run("UPDATE posts SET scheduled_at = ? WHERE id = ?", scheduled_at, id);
    saveDb();
    return { post_id: id, scheduled_at, content_edited };
  },
);

export const DELETE = deleteOwned(
  "post_id",
  30,
  "予約投稿",
  `posts WHERE id = ? AND user_id = ? AND ${WAITING}`,
);
