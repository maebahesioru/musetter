import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/middleware/adminAuth";

// 管理者トークン検証
export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    const db = await getDb();

    const result = db.exec(`
      SELECT 
        r.id,
        r.reporter_id,
        reporter.username as reporter_username,
        r.reported_user_id,
        reported.username as reported_username,
        r.reported_post_id,
        p.content as reported_post_content,
        r.reason,
        r.description,
        r.status,
        r.created_at
      FROM reports r
      LEFT JOIN users reporter ON r.reporter_id = reporter.id
      LEFT JOIN users reported ON r.reported_user_id = reported.id
      LEFT JOIN posts p ON r.reported_post_id = p.id
      ORDER BY 
        CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END,
        r.created_at DESC
      LIMIT 100
    `);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const reports = result[0].values.map((row) => ({
      id: row[0] as number,
      reporter_id: row[1] as number,
      reporter_username: row[2] as string,
      reported_user_id: row[3] as number | null,
      reported_username: row[4] as string | null,
      reported_post_id: row[5] as number | null,
      reported_post_content: row[6] as string | null,
      reason: row[7] as string,
      description: row[8] as string | null,
      status: row[9] as string,
      created_at: row[10] as string,
    }));

    return NextResponse.json(reports);
  } catch (error) {
    console.error("Admin reports error:", error);
    return NextResponse.json(
      { error: "Failed to fetch reports" },
      { status: 500 }
    );
  }
}
