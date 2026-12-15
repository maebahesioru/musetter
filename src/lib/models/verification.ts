import { getDb, saveDb } from '@/lib/db';

/**
 * 期限切れの購入バッジ（blue_badge）を users.is_verified から外す。
 *
 * users.is_verified は表示用の非正規化フラグで、真実は subscriptions.expires_at。
 * 従来は本人が GET /api/shop を開いたときだけ遅延クリアしていたため、
 * 開かなければ期限切れバッジが永久に残っていた（本番 user id=1 で実測:
 * blue_badge は 2025-12-28 に期限切れ、is_verified=1 のまま）。
 * 管理者付与（is_admin / 有効な user_verifications）は対象外。
 */
let lastExpireRun = 0;
export async function expireStaleBlueBadges(force = false): Promise<number> {
  // 高頻度呼び出し（認証ごと等）でも60秒に1回まで
  if (!force && Date.now() - lastExpireRun < 60_000) return 0;
  lastExpireRun = Date.now();
  const db = await getDb();
  db.run(`
    UPDATE users SET is_verified = 0
    WHERE is_verified = 1
      AND COALESCE(is_admin, 0) = 0
      AND NOT EXISTS (
        SELECT 1 FROM subscriptions s
        WHERE s.user_id = users.id
          AND s.type IN ('blue_badge', 'badge_gold', 'badge_gray', 'badge_purple', 'premium')
          AND datetime(s.expires_at) > datetime('now')
      )
      AND NOT EXISTS (
        SELECT 1 FROM user_verifications v
        WHERE v.user_id = users.id
          AND (v.expires_at IS NULL OR datetime(v.expires_at) > datetime('now'))
      )
  `);
  const changed = db.getRowsModified();
  if (changed > 0) {
    await saveDb();
  }
  return changed;
}
