import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/middleware/adminAuth";
import { parseStrictId } from "@/lib/queryParams";
import { logAdminActivity } from "@/lib/adminActivityLog";

// 管理者トークン検証
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const { id } = await params;
    const reportId = parseStrictId(id);

    if (reportId === null) {
      return NextResponse.json({ error: "Invalid report ID" }, { status: 400 });
    }

    const body = await readJsonSafe(request);
    const { action } = body;

    if (!action || !["resolve", "dismiss"].includes(action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    const db = await getDb();

    // 報告が存在するか確認
    const existing = db.exec("SELECT id FROM reports WHERE id = ?", [reportId]);
    if (existing.length === 0 || existing[0].values.length === 0) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }

    const newStatus = action === "resolve" ? "resolved" : "dismissed";

    db.run("UPDATE reports SET status = ? WHERE id = ?", [newStatus, reportId]);
    await saveDb();

    await logAudit("ADMIN_ACTION", {
      details: `Report ${reportId} ${newStatus}`,
    });
    await logAdminActivity("REPORT_" + action.toUpperCase(), "report", reportId, newStatus);

    return NextResponse.json({ success: true, status: newStatus });
  } catch (error) {
    console.error("Admin report action error:", error);
    return NextResponse.json(
      { error: "Failed to update report" },
      { status: 500 }
    );
  }
}
