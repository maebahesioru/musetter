import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDbSoon } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { parseStrictId, parseBoundedInt } from "@/lib/queryParams";
import { isBlockedBetween } from "@/lib/privacy";

// プロフィール閲覧を記録
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ success: false });
    }

    const { id } = await params;
    const profileUserId = parseStrictId(id);
    if (profileUserId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    // 自分のプロフィールは記録しない
    if (profileUserId === authUser.userId) {
      return NextResponse.json({ success: true });
    }

    const db = await getDb();

    // 存在しないユーザーへの閲覧記録は作らない
    const targetUser = db.exec("SELECT id FROM users WHERE id = ?", [profileUserId]);
    if (targetUser.length === 0 || targetUser[0].values.length === 0) {
      return NextResponse.json({ success: true });
    }

    // ブロック関係にある相手の閲覧は記録しない
    if (await isBlockedBetween(authUser.userId, profileUserId)) {
      return NextResponse.json({ success: true });
    }

    // 同じユーザーからの閲覧は1時間に1回まで記録
    const recentView = db.exec(
      `SELECT id FROM profile_views 
       WHERE profile_user_id = ? AND viewer_user_id = ? 
       AND viewed_at > datetime('now', '-1 hour')`,
      [profileUserId, authUser.userId]
    );

    if (recentView.length > 0 && recentView[0].values.length > 0) {
      return NextResponse.json({ success: true });
    }

    db.run(
      "INSERT INTO profile_views (profile_user_id, viewer_user_id) VALUES (?, ?)",
      [profileUserId, authUser.userId]
    );

    void saveDbSoon();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Record profile view error:", error);
    return NextResponse.json({ success: false });
  }
}

// プロフィール閲覧者一覧を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const profileUserId = parseStrictId(id);
    if (profileUserId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    // 自分のプロフィールの閲覧者のみ取得可能
    if (profileUserId !== authUser.userId) {
      return NextResponse.json({ error: "権限がありません" }, { status: 403 });
    }


    const db = await getDb();
    
    // 最新の閲覧者を取得（同一ユーザーは最新のみ）
    const result = db.exec(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified,
              MAX(pv.viewed_at) as last_viewed_at,
              COUNT(*) as view_count
       FROM profile_views pv
       JOIN users u ON u.id = pv.viewer_user_id
       WHERE pv.profile_user_id = ?
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks b
           WHERE (b.user_id = ? AND b.blocked_user_id = u.id)
              OR (b.user_id = u.id AND b.blocked_user_id = ?)
         )
       GROUP BY pv.viewer_user_id
       ORDER BY last_viewed_at DESC, pv.viewer_user_id DESC
       LIMIT ? OFFSET ?`,
      [profileUserId, authUser.userId, authUser.userId,
       parseBoundedInt(request.nextUrl.searchParams.get("limit"), 100, 1, 200),
       parseBoundedInt(request.nextUrl.searchParams.get("offset"), 0, 0, 1000000)]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const viewers = result[0].values.map((row) => ({
      id: row[0],
      username: row[1],
      display_name: row[2],
      avatar_url: row[3],
      is_verified: row[4],
      last_viewed_at: row[5],
      view_count: row[6],
    }));

    return NextResponse.json(viewers);
  } catch (error) {
    console.error("Get profile viewers error:", error);
    return NextResponse.json({ error: "Failed to get profile viewers" }, { status: 500 });
  }
}
