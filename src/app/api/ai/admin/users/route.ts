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

export const PATCH = admin((b) => {
  const id = adminTarget(b),
    updates: string[] = [],
    params = [];
  for (const [k, c] of [
    ["suspended", "is_suspended"],
    ["is_verified", "is_verified"],
  ])
    if (typeof b[k] === "boolean") {
      updates.push(c + " = ?");
      params.push(b[k] ? 1 : 0);
    }
  for (const k of ["risk_label", "badge_label"])
    if (k in b) {
      updates.push(k + " = ?");
      params.push(typeof b[k] === "string" ? b[k].slice(0, 50) : null);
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

export const DELETE = admin((b) => {
  need(b.confirm === true, "削除するには { confirm: true } が必要です");
  const user_id = adminTarget(b),
    username =
      val("SELECT username FROM users WHERE id = ?", user_id) ??
      fail("ユーザーが見つかりません", 404);
  deleteUserCascade(user_id);
  invalidateTrendsCache();
  return { deleted: true, user_id, username };
});
