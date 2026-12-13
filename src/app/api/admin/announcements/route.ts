import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import { requireAdmin } from "@/lib/middleware/adminAuth";
import { parseStrictId } from "@/lib/queryParams";
import { logAdminActivity } from "@/lib/adminActivityLog";

// アナウンス一覧取得
export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const db = await getDb();
    
    // テーブル作成
    db.run(`
      CREATE TABLE IF NOT EXISTS announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        type TEXT DEFAULT 'info',
        is_active INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);
    
    const result = db.exec("SELECT id, title, content, type, is_active, created_at FROM announcements ORDER BY created_at DESC");
    if (result.length === 0) return NextResponse.json([]);

    // sql.js は TEXT 列でも BLOB を Uint8Array で返すことがある（過去の不正書き込みで混入）。
    // 文字列以外は既定値へ丸め、必須項目が欠けた行は一覧から除外して UI のクラッシュを防ぐ。
    const toText = (value: unknown, fallback: string): string => {
      if (typeof value === "string") return value;
      if (typeof value === "number") return String(value);
      return fallback;
    };

    const announcements = result[0].values
      .map((row) => ({
        id: Number(row[0]),
        title: toText(row[1], ""),
        content: toText(row[2], ""),
        type: toText(row[3], "info"),
        is_active: Number(row[4]) ? 1 : 0,
        created_at: toText(row[5], ""),
      }))
      .filter((a) => Number.isInteger(a.id) && a.id > 0 && a.title !== "" && a.content !== "");

    return NextResponse.json(announcements);
  } catch (error) {
    console.error("Get announcements error:", error);
    return NextResponse.json({ error: "Failed to get announcements" }, { status: 500 });
  }
}

// アナウンス作成
export async function POST(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const { title, content, type } = await readJsonSafe(request);
    
    if (typeof title !== "string" || typeof content !== "string" || !title || !content) {
      return NextResponse.json({ error: "Title and content required" }, { status: 400 });
    }
    if (type !== undefined && type !== null && typeof type !== "string") {
      return NextResponse.json({ error: "Invalid type" }, { status: 400 });
    }

    const db = await getDb();
    
    db.run(`
      CREATE TABLE IF NOT EXISTS announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        type TEXT DEFAULT 'info',
        is_active INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);
    
    db.run(
      "INSERT INTO announcements (title, content, type) VALUES (?, ?, ?)",
      [title, content, type || "info"]
    );
    
    await saveDb();
    await logAdminActivity("ANNOUNCEMENT_CREATE", "announcement", undefined, `${title} (${type || "info"})`);
    return NextResponse.json({ success: true, message: "アナウンスを作成しました" });
  } catch (error) {
    console.error("Create announcement error:", error);
    return NextResponse.json({ error: "Failed to create announcement" }, { status: 500 });
  }
}

// アナウンス更新（有効/無効切り替え）
export async function PATCH(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const body = await readJsonSafe(request);
    const announcementId = Number(body.id);
    if (!Number.isInteger(announcementId) || announcementId <= 0) {
      return NextResponse.json({ error: "有効な ID が必要です" }, { status: 400 });
    }
    const isActive = body.is_active ? 1 : 0;
    
    const db = await getDb();
    db.run("UPDATE announcements SET is_active = ? WHERE id = ?", [isActive, announcementId]);
    await saveDb();
    await logAdminActivity("ANNOUNCEMENT_UPDATE", "announcement", announcementId, `is_active=${isActive}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Update announcement error:", error);
    return NextResponse.json({ error: "Failed to update announcement" }, { status: 500 });
  }
}

// アナウンス削除
export async function DELETE(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    
    if (!id) {
      return NextResponse.json({ error: "ID required" }, { status: 400 });
    }

    const announcementId = parseStrictId(id);
    if (announcementId === null) {
      return NextResponse.json({ error: "有効な ID が必要です" }, { status: 400 });
    }

    const db = await getDb();
    // getRowsModified は saveDb（db.export）でリセットされるため存在確認で判定する
    const exists = db.exec("SELECT id FROM announcements WHERE id = ?", [announcementId]);
    if (exists.length === 0 || exists[0].values.length === 0) {
      return NextResponse.json({ error: "アナウンスが見つかりません" }, { status: 404 });
    }

    db.run("DELETE FROM announcements WHERE id = ?", [announcementId]);
    await saveDb();
    await logAdminActivity("ANNOUNCEMENT_DELETE", "announcement", announcementId, `アナウンス id=${announcementId} を削除`);

    return NextResponse.json({ success: true, deleted: 1, message: "アナウンスを削除しました" });
  } catch (error) {
    console.error("Delete announcement error:", error);
    return NextResponse.json({ error: "Failed to delete announcement" }, { status: 500 });
  }
}
