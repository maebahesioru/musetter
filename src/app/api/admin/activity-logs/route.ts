import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAdmin } from "@/lib/middleware/adminAuth";
import { parseBoundedInt } from "@/lib/queryParams";
import { ensureAdminActivityTable, logAdminActivity } from "@/lib/adminActivityLog";

// アクティビティログ一覧取得
export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    await ensureAdminActivityTable();
    const db = await getDb();
    const { searchParams } = new URL(request.url);
    const limit = parseBoundedInt(searchParams.get("limit"), 100, 1, 200);
    const offset = parseBoundedInt(searchParams.get("offset"), 0, 0, 1000000);
    const action = searchParams.get("action");

    let query = `SELECT * FROM admin_activity_logs`;
    const params: (string | number)[] = [];

    if (action) {
      query += ` WHERE action LIKE ?`;
      params.push(`%${action}%`);
    }

    query += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const result = db.exec(query, params);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const logs = result[0].values.map((row) => ({
      id: row[0],
      action: row[1],
      target_type: row[2],
      target_id: row[3],
      details: row[4],
      admin_id: row[5],
      created_at: row[6],
    }));

    return NextResponse.json(logs);
  } catch (error) {
    console.error("Get activity logs error:", error);
    return NextResponse.json({ error: "Failed to get logs" }, { status: 500 });
  }
}

// ログ削除（古いログのクリーンアップ）
export async function DELETE(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    await ensureAdminActivityTable();
    const db = await getDb();
    const { searchParams } = new URL(request.url);
    const days = parseBoundedInt(searchParams.get("days"), 30, 1, 3650);

    db.run(
      `DELETE FROM admin_activity_logs WHERE created_at < datetime('now', '-' || ? || ' days')`,
      [days]
    );
    await saveDb();

    await logAdminActivity("LOGS_CLEANUP", "logs", undefined, `${days}日以前のログを削除`);

    return NextResponse.json({ success: true, message: `${days}日以前のログを削除しました` });
  } catch (error) {
    console.error("Delete logs error:", error);
    return NextResponse.json({ error: "Failed to delete logs" }, { status: 500 });
  }
}
