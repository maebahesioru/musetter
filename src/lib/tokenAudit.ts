import { marks, rows, val, type Row } from "./db";
import { activeViewToken } from "./viewTokens";

// トークンの状態表示と監査ビュー（本人が自分のトークンの発行・最終使用・操作履歴を見る）。
// 有効期限の強制導入はしない（既存利用者を締め出すため）。代わりに、最終使用日時の表示と
// 発行・ローテーション・失効・閲覧トークン発行／失効の履歴を本人がいつでも確認できるようにし、
// 漏洩や不正使用に本人が自分で気づける形で Abdurahiman の提案（期限か、最終使用表示＋監査）に応える。
export const TOKEN_AUDIT_ACTIONS = [
  "ai_token_issue",
  "ai_token_self_rotate",
  "ai_token_emergency_revoke",
  "ai_view_token_issue",
  "ai_view_token_revoke",
] as const;

// 現在有効なAIトークン（通常は1つ）。トークンの値やハッシュは返さない。
export const activeAiTokens = (userId: number) =>
  rows(
    "SELECT id, label, created_at, last_used_at, expires_at FROM ai_tokens WHERE user_id = ? AND revoked_at IS NULL ORDER BY id DESC",
    userId,
  );

// 監査ログの details は JSON 文字列。監査ビューでは既知のキーだけを抜き出して返す
// （想定外の内容が混ざっていても、そのまま素通ししない）。
const shapeDetails = (raw: unknown) => {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed = JSON.parse(raw) as Row;
    const out: Row = {};
    if (typeof parsed.revoked_count === "number") out.revoked_count = parsed.revoked_count;
    if (typeof parsed.via === "string") out.via = parsed.via.slice(0, 50);
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
};

export const tokenAuditEvents = (userId: number, limit: number, offset: number) => {
  const where = `user_id = ? AND action IN (${marks([...TOKEN_AUDIT_ACTIONS])})`,
    events = rows(
      `SELECT id, action, ip_address, user_agent, details, created_at FROM audit_logs WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
      userId,
      ...TOKEN_AUDIT_ACTIONS,
      limit,
      offset,
    );
  return {
    events: events.map((e) => ({ ...e, details: shapeDetails(e.details) })),
    total: Number(
      val(`SELECT COUNT(*) FROM audit_logs WHERE ${where}`, userId, ...TOKEN_AUDIT_ACTIONS) ?? 0,
    ),
  };
};

export const tokenOverview = (userId: number) => {
  const tokens = activeAiTokens(userId),
    view = activeViewToken(userId) as Row | null;
  return {
    ai_tokens: tokens,
    ai_token_active_count: tokens.length,
    view_token: view
      ? { id: view.id, created_at: view.created_at, last_used_at: view.last_used_at }
      : null,
  };
};
