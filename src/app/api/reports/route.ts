import { isAdmin } from "@/lib/admin";
import {
  act,
  api,
  limit,
  me,
  need,
  page,
  rows,
  run,
  saveDb,
  val,
  isId,
  str,
  type In,
} from "@/lib/open";

export const POST = act(
  "Create report error:",
  (
    u,
    {
      reportedUserId: user,
      reportedPostId: post,
      reason,
      description,
    }: In<"reportedUserId" | "reportedPostId" | "reason" | "description">,
  ) => {
    limit(`report:${u}`, 10, "報告が多すぎます。しばらく待ってから再試行してください。", 3600000);
    const ok = (v: unknown): v is number | null | undefined => v == null || isId(v);
    need(reason, "reason is required");
    need(ok(user), "reportedUserId が不正です");
    need(ok(post), "reportedPostId が不正です");
    need((user ?? post) != null, "reportedUserId or reportedPostId is required");
    need(
      typeof reason === "string" &&
        [
          "spam",
          "harassment",
          "hate_speech",
          "violence",
          "misinformation",
          "impersonation",
          "other",
        ].includes(reason),
      "Invalid reason",
    );
    need(user !== u, "自分自身を報告することはできません");
    need(
      user == null || val("SELECT 1 FROM users WHERE id = ?", user),
      "報告対象のユーザーが存在しません",
      404,
    );
    need(
      post == null || val("SELECT 1 FROM posts WHERE id = ?", post),
      "報告対象の投稿が存在しません",
      404,
    );
    need(
      !val(
        `SELECT 1 FROM reports WHERE reporter_id = ? AND ${post ? "reported_post_id" : "reported_user_id"} = ? AND created_at > datetime('now', '-24 hours')`,
        u,
        post ?? user ?? null,
      ),
      "既に報告済みです",
    );
    run(
      "INSERT INTO reports (reporter_id, reported_user_id, reported_post_id, reason, description) VALUES (?, ?, ?, ?, ?)",
      u,
      user ?? null,
      post ?? null,
      reason,
      str(description) || null,
    );
    saveDb();
    return { message: "報告を受け付けました。ご協力ありがとうございます。" };
  },
  "Failed to create report",
);

export const GET = api(
  "Get reports error:",
  async (r, _, q) => {
    need(isAdmin((await me(r)).userId), "管理者権限が必要です", 403);
    return rows(
      "SELECT r.*, reporter.username as reporter_username, reported_user.username as reported_username, p.content as post_content FROM reports r LEFT JOIN users reporter ON r.reporter_id = reporter.id LEFT JOIN users reported_user ON r.reported_user_id = reported_user.id LEFT JOIN posts p ON r.reported_post_id = p.id WHERE r.status = ? ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?",
      q.get("status") || "pending",
      ...page(q, 100, 200),
    );
  },
  "Failed to get reports",
);
