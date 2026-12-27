import { deletePost } from "@/lib/cleanup";
import { api, claim, fail, need, ok, one, rows, run, self, isId, type In } from "@/lib/open";
import { sanitizeContent, isValidPostContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { parseClientDateTime } from "@/lib/utils/date";

export const GET = api(
  "Failed to fetch scheduled posts:",
  async (r, _, q) =>
    rows(
      "SELECT p.*, u.username, u.display_name, u.avatar_url FROM posts p JOIN users u ON p.user_id = u.id WHERE p.user_id = ? AND p.is_published = 0 AND p.scheduled_at IS NOT NULL ORDER BY p.scheduled_at ASC",
      await self(r, q.get("userId")),
    ),
  "Failed to fetch scheduled posts",
);

const mine = (u: number, id: unknown) => {
  need(isId(id), "postId が不正です");
  const p =
    one("SELECT user_id FROM posts WHERE id = ? AND is_published = 0", id) ??
    fail("Post not found", 404);
  need(p.user_id === u, "Unauthorized", 403);
  return id;
};

export const DELETE = claim(
  "Failed to delete scheduled post:",
  (u, { postId }: In<"postId">) => {
    deletePost(mine(u, postId));
    return { success: true };
  },
  "Failed to delete scheduled post",
);

export const PUT = claim(
  "Failed to update scheduled post:",
  (u, { postId, content, scheduledAt }: In<"postId" | "content" | "scheduledAt">) => {
    const set: { content?: string; scheduled_at?: string } = {},
      max = getMaxPostLength(),
      last = new Date(),
      id = mine(u, postId);
    if (content !== undefined) {
      need(typeof content === "string", "本文は文字列で指定してください");
      set.content = sanitizeContent(content);
      need(isValidPostContent(set.content, max), `本文は1〜${max}文字である必要があります`);
    }
    if (scheduledAt !== undefined) {
      const d =
        (typeof scheduledAt === "string" && parseClientDateTime(scheduledAt)) ||
        fail("予約日時が不正です");
      last.setFullYear(last.getFullYear() + 3);
      need(d > new Date(), "予約日時は現在より後である必要があります");
      need(d <= last, "予約は最大3年先までです");
      set.scheduled_at = d.toISOString();
    }
    for (const [k, v] of Object.entries(set)) run(`UPDATE posts SET ${k} = ? WHERE id = ?`, v, id);
    return ok();
  },
  "Failed to update scheduled post",
);
