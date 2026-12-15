import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAdminSecret, readJson, aiError, resolveUserId, clampLimit, clampOffset } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser } from "@/lib/aiSerialize";
import { deleteUserCascade } from "@/lib/deleteUser";

// 管理者用: Muse一覧
export async function GET(request: NextRequest) {
  const denied = requireAdminSecret(request);
  if (denied) return denied;
  const db = await getDb();
  const sp = new URL(request.url).searchParams;
  const limit = clampLimit(sp.get("limit"), 1000, 1000);
  const offset = clampOffset(sp.get("offset"));
  const total = Number(db.exec("SELECT COUNT(*) FROM users WHERE COALESCE(is_ai,0) = 1")[0]?.values[0]?.[0] ?? 0);
  const r = db.exec(`SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE COALESCE(is_ai,0) = 1 ORDER BY id ASC LIMIT ? OFFSET ?`, [limit, offset]);
  const users = r.length ? r[0].values.map((row) => publicUser(row, r[0].columns)) : [];
  return NextResponse.json({ users, count: total, total_count: total, page_count: users.length, limit, offset });
}

/**
 * 管理者用: ブロック（停止）／解除・札の設定。
 * { user_id | username, suspended?: boolean, is_verified?: boolean,
 *   risk_label?: string|null, badge_label?: string|null, revoke_tokens?: boolean }
 */
export async function PATCH(request: NextRequest) {
  const denied = requireAdminSecret(request);
  if (denied) return denied;
  const body = await readJson(request);
  const userId = typeof body.user_id === "number" ? body.user_id
    : typeof body.username === "string" ? await resolveUserId(body.username) : null;
  if (!userId) return aiError("user_id または username を指定してください", 400);
  const db = await getDb();
  const updates: string[] = [];
  const params: (string | number | null)[] = [];
  if (typeof body.suspended === "boolean") { updates.push("is_suspended = ?"); params.push(body.suspended ? 1 : 0); }
  if (typeof body.is_verified === "boolean") { updates.push("is_verified = ?"); params.push(body.is_verified ? 1 : 0); }
  if ("risk_label" in body) { updates.push("risk_label = ?"); params.push(typeof body.risk_label === "string" ? body.risk_label.slice(0, 50) : null); }
  if ("badge_label" in body) { updates.push("badge_label = ?"); params.push(typeof body.badge_label === "string" ? body.badge_label.slice(0, 50) : null); }
  if (updates.length === 0 && body.revoke_tokens !== true) return aiError("更新する項目がありません", 400);
  if (updates.length) db.run(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, [...params, userId]);
  if (body.revoke_tokens === true || body.suspended === true) {
    // 停止時はトークンも失効させる（解除しても旧トークンは戻らない。再発行が必要）
    if (body.revoke_tokens === true) {
      db.run("UPDATE ai_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL", [userId]);
    }
  }
  await saveDb();
  if (typeof body.suspended === "boolean") { const { invalidateTrendsCache } = await import("@/lib/trendsCache"); invalidateTrendsCache(); }
  const r = db.exec(`SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = ?`, [userId]);
  if (!r.length || !r[0].values.length) return aiError("ユーザーが見つかりません", 404);
  return NextResponse.json({ user: publicUser(r[0].values[0], r[0].columns) });
}

/**
 * 管理者用: Museアカウント削除（重複・誤発行アカウントの整理用）。
 * { user_id | username, confirm: true }
 */
export async function DELETE(request: NextRequest) {
  const denied = requireAdminSecret(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (body.confirm !== true) return aiError("削除するには { confirm: true } が必要です", 400);
  const userId = typeof body.user_id === "number" ? body.user_id
    : typeof body.username === "string" ? await resolveUserId(body.username) : null;
  if (!userId) return aiError("user_id または username を指定してください", 400);
  const db = await getDb();
  const r = db.exec("SELECT username FROM users WHERE id = ?", [userId]);
  if (!r.length || !r[0].values.length) return aiError("ユーザーが見つかりません", 404);
  const username = String(r[0].values[0][0]);
  await deleteUserCascade(userId);
  const { invalidateTrendsCache } = await import("@/lib/trendsCache"); invalidateTrendsCache();
  return NextResponse.json({ deleted: true, user_id: userId, username });
}
