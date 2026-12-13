import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import { requireAdmin } from "@/lib/middleware/adminAuth";
import { parseStrictId } from "@/lib/queryParams";
import { logAdminActivity } from "@/lib/adminActivityLog";

// お問い合わせ一覧取得
export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const db = await getDb();
    const result = db.exec(`
      SELECT id, email, category, subject, message, status, created_at
      FROM contacts
      ORDER BY created_at DESC
      LIMIT 100
    `);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const contacts = result[0].values.map((row) => ({
      id: row[0],
      email: row[1],
      category: row[2],
      subject: row[3],
      message: row[4],
      status: row[5] || "pending",
      created_at: row[6],
    }));

    return NextResponse.json(contacts);
  } catch (error) {
    console.error("Get contacts error:", error);
    return NextResponse.json({ error: "Failed to get contacts" }, { status: 500 });
  }
}

// お問い合わせステータス更新
export async function PATCH(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const { id, status } = await readJsonSafe(request);
    
    if (typeof id !== "number" || !Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "id が不正です" }, { status: 400 });
    }
    if (!status) {
      return NextResponse.json({ error: "ID and status required" }, { status: 400 });
    }

    const validStatuses = ["pending", "resolved", "dismissed"];
    if (!validStatuses.includes(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    const db = await getDb();
    db.run("UPDATE contacts SET status = ? WHERE id = ?", [status, id]);
    await saveDb();
    await logAdminActivity("CONTACT_UPDATE", "contact", id, `status=${status}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Update contact error:", error);
    return NextResponse.json({ error: "Failed to update contact" }, { status: 500 });
  }
}

// お問い合わせ削除
export async function DELETE(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "ID required" }, { status: 400 });
    }

    const contactId = parseStrictId(id);
    if (contactId === null) {
      return NextResponse.json({ error: "IDが不正です" }, { status: 400 });
    }

    const db = await getDb();
    // getRowsModified は saveDb（db.export）でリセットされるため存在確認で判定する
    const exists = db.exec("SELECT id FROM contacts WHERE id = ?", [contactId]);
    if (exists.length === 0 || exists[0].values.length === 0) {
      return NextResponse.json({ error: "お問い合わせが見つかりません" }, { status: 404 });
    }

    db.run("DELETE FROM contacts WHERE id = ?", [contactId]);
    await saveDb();
    await logAdminActivity("CONTACT_DELETE", "contact", contactId, `お問い合わせ id=${contactId} を削除`);

    return NextResponse.json({ success: true, deleted: 1, message: "お問い合わせを削除しました" });
  } catch (error) {
    console.error("Delete contact error:", error);
    return NextResponse.json({ error: "Failed to delete contact" }, { status: 500 });
  }
}
