import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";

// 自分をブロックしているユーザー一覧を取得
export async function GET(request: NextRequest) {
  try {
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const db = await getDb();
    const result = db.exec(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, ub.created_at as blocked_at
       FROM user_blocks ub
       JOIN users u ON u.id = ub.user_id
       WHERE ub.blocked_user_id = ?
       ORDER BY ub.created_at DESC`,
      [authUser.userId]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const users = result[0].values.map((row) => ({
      id: row[0],
      username: row[1],
      display_name: row[2],
      avatar_url: row[3],
      blocked_at: row[4],
    }));

    return NextResponse.json(users);
  } catch (error) {
    console.error("Get blocked-by users error:", error);
    return NextResponse.json({ error: "Failed to get blocked-by users" }, { status: 500 });
  }
}
