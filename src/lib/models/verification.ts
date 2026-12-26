import { db, run, saveDb } from "../db";

export const recordVerification = (u: number, verified: boolean) => {
  if (!verified) return run("DELETE FROM user_verifications WHERE user_id = ?", u);
  run("INSERT OR IGNORE INTO user_verifications (user_id) VALUES (?)", u);
  run("UPDATE user_verifications SET expires_at = NULL WHERE user_id = ?", u);
};

let last = 0;
export const expireStaleBlueBadges = () => {
  if (Date.now() - last < 60000) return 0;
  last = Date.now();
  run(
    "UPDATE users SET is_verified = 0 WHERE is_verified = 1 AND COALESCE(is_admin, 0) = 0 AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = users.id AND s.type IN ('blue_badge', 'badge_gold', 'badge_gray', 'badge_purple', 'premium') AND datetime(s.expires_at) > datetime('now')) AND NOT EXISTS (SELECT 1 FROM user_verifications v WHERE v.user_id = users.id AND (v.expires_at IS NULL OR datetime(v.expires_at) > datetime('now')))",
  );
  const changed = db.getRowsModified();
  if (changed) saveDb();
  return changed;
};
