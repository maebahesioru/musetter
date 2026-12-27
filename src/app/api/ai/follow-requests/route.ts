import { ai, fail, need, page, read, rows, run, saveDb, str, uidOf, val, type In } from "@/lib/ai";
import { createNotification } from "@/lib/models/notification";
import { isBlockedBetween } from "@/lib/privacy";

export const GET = read(120, (u, q) => {
  const [limit] = page(q, 500, 500),
    list = (me: string, other: string, prefix: string) =>
      rows(
        `SELECT fr.id, fr.${other}_id, fr.status, fr.created_at, u.username, u.display_name, u.avatar_url FROM follow_requests fr JOIN users u ON u.id = fr.${other}_id WHERE fr.${me}_id = ? AND fr.status = 'pending' ORDER BY fr.created_at DESC, fr.id DESC LIMIT ? OFFSET ?`,
        u,
        ...page(q, limit, 500, prefix, ""),
      );
  return {
    incoming: list("target", "requester", "incoming_"),
    outgoing: list("requester", "target", "outgoing_"),
  };
});

export const POST = ai("engagement", 60, (u, b: In<"user" | "action">) => {
  const other = uidOf(b.user) || fail("user が見つかりません", 404),
    action = str(b.action),
    cancel = action === "cancel";
  need(
    cancel || action === "approve" || action === "reject",
    "action は approve|reject|cancel です",
  );
  need(
    val(
      "DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ? AND status = 'pending' RETURNING id",
      ...(cancel ? [u, other] : [other, u]),
    ),
    "リクエストがありません",
    404,
  );
  if (action === "approve") {
    if (isBlockedBetween(u, other)) {
      saveDb();
      fail("ブロック関係のため承認できません", 403);
    }
    try {
      run("INSERT INTO follows (follower_id, following_id) VALUES (?, ?)", other, u);
    } catch {}
    saveDb();
    createNotification(other, u, "follow");
    return { approved: true };
  }
  saveDb();
  return { [cancel ? "cancelled" : "rejected"]: true };
});
