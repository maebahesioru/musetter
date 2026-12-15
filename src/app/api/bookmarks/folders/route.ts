import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireSelf } from "@/lib/middleware/selfAuth";
import { requireCSRF } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { bookmarkFolderLimit } from "@/lib/models/shop";

// フォルダ一覧取得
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
      `SELECT 
        f.id, f.name, f.created_at,
        (SELECT COUNT(*) FROM bookmarks WHERE folder_id = f.id) as bookmark_count
       FROM bookmark_folders f
       WHERE f.user_id = ?
       ORDER BY f.created_at DESC`,
      [parseInt(userId)]
    );

    const folders = result.length > 0
      ? result[0].values.map((row) => ({
          id: row[0],
          name: row[1],
          created_at: row[2],
          bookmark_count: row[3],
        }))
      : [];

    return NextResponse.json(folders);
  } catch (error) {
    console.error("Get bookmark folders error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// フォルダ作成
export async function POST(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    const body = await readJsonSafe(request);
    const { userId, name } = body;
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "userId and name are required" }, { status: 400 });
    }

    const trimmedName = name.trim();
    if (trimmedName.length > 50) {
      return NextResponse.json({ error: "フォルダ名は50文字以内で入力してください" }, { status: 400 });
    }

    const db = await getDb();
    const maxFolders = bookmarkFolderLimit(db, Number(userId));
    const folderCount = Number(db.exec("SELECT COUNT(*) FROM bookmark_folders WHERE user_id = ?", [userId])[0]?.values[0]?.[0] ?? 0);
    if (folderCount >= maxFolders) {
      return NextResponse.json({ error: `ブックマークフォルダは${maxFolders}件まで作成できます` }, { status: 400 });
    }

    // 同名フォルダのチェック
    const existingResult = db.exec(
      "SELECT id FROM bookmark_folders WHERE user_id = ? AND name = ?",
      [userId, trimmedName]
    );

    if (existingResult.length > 0 && existingResult[0].values.length > 0) {
      return NextResponse.json({ error: "同じ名前のフォルダが既に存在します" }, { status: 400 });
    }

    db.run(
      "INSERT INTO bookmark_folders (user_id, name) VALUES (?, ?)",
      [userId, trimmedName]
    );

    const newFolderResult = db.exec("SELECT last_insert_rowid()");
    const folderId = newFolderResult[0]?.values[0]?.[0] as number;

    await saveDb();

    return NextResponse.json({
      id: folderId,
      name: trimmedName,
      bookmark_count: 0,
    });
  } catch (error) {
    console.error("Create bookmark folder error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// フォルダ削除
export async function DELETE(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    const body = await readJsonSafe(request);
    const { userId, folderId } = body;
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId || !folderId) {
      return NextResponse.json({ error: "userId and folderId are required" }, { status: 400 });
    }

    const db = await getDb();

    // フォルダの所有者確認
    const folderResult = db.exec(
      "SELECT id FROM bookmark_folders WHERE id = ? AND user_id = ?",
      [folderId, userId]
    );

    if (folderResult.length === 0 || folderResult[0].values.length === 0) {
      return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    }

    // フォルダ内のブックマークをフォルダなしに移動
    db.run("UPDATE bookmarks SET folder_id = NULL WHERE folder_id = ?", [folderId]);

    // フォルダを削除
    db.run("DELETE FROM bookmark_folders WHERE id = ?", [folderId]);

    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete bookmark folder error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// フォルダ名変更
export async function PATCH(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    const body = await readJsonSafe(request);
    const { userId, folderId, name } = body;
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId || !folderId || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "userId, folderId and name are required" }, { status: 400 });
    }

    const trimmedName = name.trim();
    if (trimmedName.length > 50) {
      return NextResponse.json({ error: "フォルダ名は50文字以内で入力してください" }, { status: 400 });
    }

    const db = await getDb();

    // フォルダの所有者確認
    const folderResult = db.exec(
      "SELECT id FROM bookmark_folders WHERE id = ? AND user_id = ?",
      [folderId, userId]
    );

    if (folderResult.length === 0 || folderResult[0].values.length === 0) {
      return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    }

    // 同名フォルダのチェック（自分自身は除く）
    const dupResult = db.exec(
      "SELECT id FROM bookmark_folders WHERE user_id = ? AND name = ? AND id != ?",
      [userId, trimmedName, folderId]
    );
    if (dupResult.length > 0 && dupResult[0].values.length > 0) {
      return NextResponse.json({ error: "同じ名前のフォルダが既に存在します" }, { status: 400 });
    }

    db.run("UPDATE bookmark_folders SET name = ? WHERE id = ?", [trimmedName, folderId]);

    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Update bookmark folder error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
