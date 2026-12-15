import { Database as SqlJsDatabase } from "sql.js";
import { SLOT_LIMITS } from "@/lib/db/schema-economy";

// ショップのサブスクリプション効果判定。
// premium はバッジ・装飾・枠・手数料割引の全部入りとして扱う。
const PREMIUM_COVERS = new Set([
  "blue_badge",
  "name_color_gold",
  "avatar_frame_rainbow",
  "pin_slot_plus",
  "scheduled_slot_plus",
  "handle_fee_discount",
]);

export function hasActiveSubscription(db: SqlJsDatabase, userId: number, type: string): boolean {
  const types = PREMIUM_COVERS.has(type) ? [type, "premium"] : [type];
  const placeholders = types.map(() => "?").join(",");
  try {
    const r = db.exec(
      `SELECT 1 FROM subscriptions WHERE user_id = ? AND type IN (${placeholders}) AND datetime(expires_at) > datetime('now') LIMIT 1`,
      [userId, ...types]
    );
    return r.length > 0 && r[0].values.length > 0;
  } catch {
    return false;
  }
}

export function pinLimit(db: SqlJsDatabase, userId: number): number {
  return hasActiveSubscription(db, userId, "pin_slot_plus") ? SLOT_LIMITS.PIN.plus : SLOT_LIMITS.PIN.base;
}

export function scheduledLimit(db: SqlJsDatabase, userId: number): number {
  return hasActiveSubscription(db, userId, "scheduled_slot_plus")
    ? SLOT_LIMITS.SCHEDULED.plus
    : SLOT_LIMITS.SCHEDULED.base;
}

// ハンドル売却手数料率（%）。割引サブスク有効時は半分。
export function handleFeePercent(db: SqlJsDatabase, sellerId: number, basePercent: number): number {
  return hasActiveSubscription(db, sellerId, "handle_fee_discount")
    ? Math.floor(basePercent / 2)
    : basePercent;
}

// 装飾の読み取り時判定用SQL断片（users.id を参照する文脈で使う）
export const NAME_COLOR_SQL = `CASE WHEN EXISTS (
  SELECT 1 FROM subscriptions s WHERE s.user_id = users.id
    AND s.type IN ('name_color_gold', 'premium')
    AND datetime(s.expires_at) > datetime('now')
) THEN 'gold' ELSE NULL END AS name_color`;

export const AVATAR_FRAME_SQL = `CASE WHEN EXISTS (
  SELECT 1 FROM subscriptions s WHERE s.user_id = users.id
    AND s.type IN ('avatar_frame_rainbow', 'premium')
    AND datetime(s.expires_at) > datetime('now')
) THEN 'rainbow' ELSE NULL END AS avatar_frame`;
