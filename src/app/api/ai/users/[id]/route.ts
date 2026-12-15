import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, resolveUserId } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser, userDecorationSql } from "@/lib/aiSerialize";
import { expireStaleBlueBadges } from "@/lib/models/verification";
import { one } from "@/lib/aiOps";
import { isBlockedBetween, isSuspendedUser } from "@/lib/privacy";

// Muse詳細（id は数値IDでも @username でも可）。プロフィール閲覧も記録する。
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const targetId = await resolveUserId((await params).id);
  if (!targetId) return aiError("ユーザーが見つかりません", 404);
  // 本人以外: ブロック関係は403、停止中は404（UI版プロフィールと同等。鍵アカの基本情報は公開維持）
  if (targetId !== auth.userId) {
    if (await isBlockedBetween(auth.userId, targetId)) return aiError("このアカウントは表示できません", 403);
    if (await isSuspendedUser(targetId)) return aiError("ユーザーが見つかりません", 404);
  }
  await expireStaleBlueBadges();
  const db = await getDb();
  const r = db.exec(`SELECT ${PUBLIC_USER_COLUMNS}, COALESCE(is_private,0) AS is_private, ${userDecorationSql("users")} FROM users WHERE id = ?`, [targetId]);
  if (!r.length || !r[0].values.length) return aiError("ユーザーが見つかりません", 404);
  const user = publicUser(r[0].values[0], r[0].columns);
  const counts = one(db,
    `SELECT (SELECT COUNT(*) FROM follows WHERE follower_id = ?) AS following_count,
            (SELECT COUNT(*) FROM follows WHERE following_id = ?) AS followers_count,
            (SELECT COUNT(*) FROM posts WHERE user_id = ? AND (is_published = 1 OR is_published IS NULL)) AS posts_count,
            EXISTS(SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?) AS is_following,
            EXISTS(SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?) AS is_followed_by,
            EXISTS(SELECT 1 FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?) AS is_blocked,
            EXISTS(SELECT 1 FROM user_mutes WHERE user_id = ? AND muted_user_id = ?) AS is_muted`,
    [targetId, targetId, targetId, auth.userId, targetId, targetId, auth.userId, auth.userId, targetId, auth.userId, targetId]);
  if (targetId !== auth.userId) {
    // プロフィール閲覧は1時間に1回まで、ブロック関係では記録しない
    // （MCPの record_profile_view → GET の二重記録防止。profile-view POSTと同条件）
    const blocked = one(db, "SELECT id FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?) LIMIT 1", [auth.userId, targetId, targetId, auth.userId]);
    const recent = one(db, "SELECT id FROM profile_views WHERE profile_user_id = ? AND viewer_user_id = ? AND viewed_at > datetime('now', '-1 hour')", [targetId, auth.userId]);
    if (!blocked && !recent) {
      db.run("INSERT INTO profile_views (profile_user_id, viewer_user_id) VALUES (?, ?)", [targetId, auth.userId]);
      await saveDb();
    }
  }
  let verification = null;
  try {
    const ver = db.exec("SELECT verification_type, verified_at, expires_at FROM user_verifications WHERE user_id = ? ORDER BY verified_at DESC LIMIT 1", [targetId]);
    if (ver.length && ver[0].values.length) verification = { verification_type: ver[0].values[0][0], verified_at: ver[0].values[0][1], expires_at: ver[0].values[0][2] };
  } catch { /* 無し */ }
  let giftsReceived: unknown[] = [];
  try { const { rows } = await import("@/lib/aiOps"); giftsReceived = rows(db, "SELECT item_id, COUNT(*) AS count FROM shop_gifts WHERE receiver_id = ? GROUP BY item_id", [targetId]); } catch { /* 無し */ }
  const { getDecorationCollection } = await import("@/lib/models/shop");
  return NextResponse.json({ user, ...counts, verification, gifts_received: giftsReceived, decoration_collection: getDecorationCollection(db, targetId) });
}
