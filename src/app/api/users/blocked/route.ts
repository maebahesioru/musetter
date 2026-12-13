import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireSelf } from "@/lib/middleware/selfAuth";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("userId");
  { const deny = await requireSelf(request, userId); if (deny) return deny; }

  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  try {
    const db = await getDb();
    const result = db.exec(`
      SELECT u.id, u.username, u.display_name, u.avatar_url
      FROM user_blocks b
      JOIN users u ON b.blocked_user_id = u.id
      WHERE b.user_id = ?
      ORDER BY b.created_at DESC
    `, [parseInt(userId)]);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const users = result[0].values.map((row) => ({
      id: row[0],
      username: row[1],
      display_name: row[2],
      avatar_url: row[3],
    }));

    return NextResponse.json(users);
  } catch (error) {
    console.error("Get blocked users error:", error);
    return NextResponse.json({ error: "Failed to get blocked users" }, { status: 500 });
  }
}
