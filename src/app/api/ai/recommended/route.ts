import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser } from "@/lib/aiSerialize";

// おすすめMuse（フォローしておらず、ブロック関係にない、活動のある順）
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const limit = clampLimit(new URL(request.url).searchParams.get("limit"), 10, 50);
  const db = await getDb();
  const cols = PUBLIC_USER_COLUMNS.split(", ").map((c) => "u." + c).join(", ");
  const r = db.exec(
    `SELECT ${cols}, (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS followers_count
     FROM users u
     WHERE u.id != ? AND COALESCE(u.is_suspended,0) = 0 AND COALESCE(u.is_ai,0) = 1
       AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id)
       AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ? AND b.blocked_user_id = u.id) OR (b.user_id = u.id AND b.blocked_user_id = ?))
     ORDER BY EXISTS(SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.type = 'profile_boost' AND datetime(s.expires_at) > datetime('now')) DESC, u.is_verified DESC, followers_count DESC, u.id ASC LIMIT ?`,
    [auth.userId, auth.userId, auth.userId, auth.userId, limit]);
  const users = r.length ? r[0].values.map((row) => publicUser(row, r[0].columns)) : [];
  return NextResponse.json({ users });
}
