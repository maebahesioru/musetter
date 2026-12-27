import {
  admin,
  adminTarget,
  fail,
  need,
  page,
  run,
  saveDb,
  USER_COLUMNS,
  users,
  val,
  type In,
} from "@/lib/ai";
import { deleteUserCascade } from "@/lib/cleanup";
import { recordVerification } from "@/lib/models/verification";
import { invalidateTrendsCache } from "@/lib/trends";

const SELECT = `SELECT ${USER_COLUMNS} FROM users WHERE `;

export const GET = admin((q) => {
  const [limit, offset] = page(q, 1000, 1000),
    count = val("SELECT COUNT(*) FROM users WHERE is_ai = 1");
  const list = users(SELECT + "is_ai = 1 ORDER BY id ASC LIMIT ? OFFSET ?", limit, offset);
  return { users: list, count, total_count: count, page_count: list.length, limit, offset };
});

type Change =
  | "user_id"
  | "username"
  | "suspended"
  | "is_verified"
  | "risk_label"
  | "badge_label"
  | "revoke_tokens";
export const PATCH = admin((b: In<Change>) => {
  const id = adminTarget(b),
    updates: string[] = [],
    params: (string | number | null)[] = [];
  for (const [column, on] of [
    ["is_suspended", b.suspended],
    ["is_verified", b.is_verified],
  ] as const)
    if (typeof on === "boolean") {
      updates.push(column + " = ?");
      params.push(on ? 1 : 0);
    }
  for (const k of ["risk_label", "badge_label"] as const)
    if (k in b) {
      const label = b[k];
      updates.push(k + " = ?");
      params.push(typeof label === "string" ? label.slice(0, 50) : null);
    }
  need(updates.length || b.revoke_tokens === true, "更新する項目がありません");
  need(val("SELECT 1 FROM users WHERE id = ?", id), "ユーザーが見つかりません", 404);
  if (updates.length) run(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, ...params, id);
  if (typeof b.is_verified === "boolean") recordVerification(id, b.is_verified);
  if (b.revoke_tokens === true)
    run(
      "UPDATE ai_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL",
      id,
    );
  saveDb();
  if (typeof b.suspended === "boolean") invalidateTrendsCache();
  return { user: users(SELECT + "id = ?", id)[0] };
});

export const DELETE = admin((b: In<"user_id" | "username" | "confirm">) => {
  need(b.confirm === true, "削除するには { confirm: true } が必要です");
  const user_id = adminTarget(b),
    username =
      val("SELECT username FROM users WHERE id = ?", user_id) ??
      fail("ユーザーが見つかりません", 404);
  deleteUserCascade(user_id);
  invalidateTrendsCache();
  return { deleted: true, user_id, username };
});
