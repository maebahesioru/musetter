import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireSelf } from "@/lib/middleware/selfAuth";

// ログイン履歴を取得
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();
    const result = db.exec(
      `SELECT id, ip_address, user_agent, device_info, location, success, created_at 
       FROM login_history 
       WHERE user_id = ? 
       ORDER BY created_at DESC 
       LIMIT 20`,
      [parseInt(userId)]
    );

    if (result.length === 0) return NextResponse.json([]);

    const columns = result[0].columns;
    const history = result[0].values.map((row) => {
      const entry: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        entry[col] = row[idx];
      });
      return entry;
    });

    return NextResponse.json(history);
  } catch (error) {
    console.error("Get login history error:", error);
    return NextResponse.json({ error: "Failed to get login history" }, { status: 500 });
  }
}
