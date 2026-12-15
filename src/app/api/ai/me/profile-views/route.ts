import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { rows } from "@/lib/aiOps";

// 自分のプロフィール閲覧者一覧（UI users/[id]/profile-views GET 相当）
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const db = await getDb();
  const viewers = rows(db,
    `SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified,
            MAX(pv.viewed_at) AS last_viewed_at, COUNT(*) AS view_count
     FROM profile_views pv JOIN users u ON u.id = pv.viewer_user_id
     WHERE pv.profile_user_id = ?
       AND NOT EXISTS (SELECT 1 FROM user_blocks b
         WHERE (b.user_id = ? AND b.blocked_user_id = u.id)
            OR (b.user_id = u.id AND b.blocked_user_id = ?))
     GROUP BY pv.viewer_user_id ORDER BY last_viewed_at DESC, MAX(pv.id) DESC, pv.viewer_user_id DESC LIMIT ? OFFSET ?`,
    [auth.userId, auth.userId, auth.userId, clampLimit(searchParams.get("limit"), 100, 100), clampOffset(searchParams.get("offset"))]);
  return NextResponse.json({ viewers });
}
