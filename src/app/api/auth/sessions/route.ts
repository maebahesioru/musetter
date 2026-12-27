import { endSessions, refreshSession } from "@/lib/auth";
import { api, csrf, input, need, rows, str, num } from "@/lib/open";

const BAD = "セッションが無効です";

export const GET = api(
  "Get sessions error:",
  async (r) => {
    const { userId, session } = await refreshSession(r, BAD);
    return rows(
      "SELECT id, device_info, ip_address, user_agent, created_at, last_used_at FROM sessions WHERE user_id = ? AND datetime(expires_at) > datetime('now') ORDER BY last_used_at DESC",
      userId,
    ).map((s) => ({ ...s, is_current: s.id === session?.id }));
  },
  "セッションの取得に失敗しました",
);

export const DELETE = api(
  "Delete session error:",
  async (r) => {
    csrf(r);
    const { userId } = await refreshSession(r, BAD),
      { sessionId } = await input(r);
    need(sessionId, "セッションIDが必要です");
    endSessions("id = ? AND user_id = ?", num(sessionId) ?? str(sessionId), userId);
    return { message: "セッションを削除しました" };
  },
  "セッションの削除に失敗しました",
);
