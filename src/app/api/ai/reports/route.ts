import { ai, fail, made, need, saveDb, text, uidOf, val, type In, must, rows } from "@/lib/ai";

import { listOwned } from "../owned";

export const POST = ai("report", 10, (u, b: In<"reason" | "post_id" | "user" | "description">) => {
  const reason = text(b.reason).trim().slice(0, 200),
    post = b.post_id ?? null,
    user = b.user ?? "";
  need(reason, "reason が必要です");
  need(post !== null || user !== "", "post_id か user のどちらかが必要です");
  need(
    post === null || (typeof post === "number" && post > 0 && Number.isInteger(post)),
    "post_id が不正です",
  );
  need(/^(string|number)$/.test(typeof user), "user が不正です");
  const target =
    user === "" ? null : uidOf(user) || fail("通報対象のユーザーが見つかりません", 404);
  need(target !== u, "自分自身を通報することはできません");
  need(
    post === null ||
      (val("SELECT user_id FROM posts WHERE id = ?", post) ??
        fail("通報対象の投稿が見つかりません", 404)) !== u,
    "自分の投稿を通報することはできません",
  );
  const id = must(
    "INSERT INTO reports (reporter_id, reported_user_id, reported_post_id, reason, description) VALUES (?, ?, ?, ?, ?) RETURNING id",
    u,
    target,
    post,
    reason,
    typeof b.description === "string" ? text(b.description).slice(0, 1000) : null,
  );
  saveDb();
  return made({ report: { id, status: "pending" } });
});

export const GET = listOwned("reports", 100, 200, (u, ...page) =>
  rows(
    "SELECT id, reported_user_id, reported_post_id, reason, status, created_at FROM reports WHERE reporter_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
    u,
    ...page,
  ),
);
