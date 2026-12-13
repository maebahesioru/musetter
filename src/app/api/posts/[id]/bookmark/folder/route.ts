import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";

function validateId(id: string): number | null {
  // parseInt("1.5") は 1 に切り捨てられるため、数字のみを厳格に受け付ける
  if (!/^[0-9]+$/.test(id)) return null;
  const num = Number.parseInt(id, 10);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

// ブックマークをフォルダへ移動（folderId=null でフォルダから外す）
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: "投稿IDが不正です" }, { status: 400 });
    }

    const body = await readJsonSafe(request);
    const rawFolderId = body?.folderId;

    let folderId: number | null = null;
    if (rawFolderId !== null && rawFolderId !== undefined) {
      if (typeof rawFolderId !== "number" || !Number.isInteger(rawFolderId) || rawFolderId <= 0) {
        return NextResponse.json({ error: "フォルダIDが不正です" }, { status: 400 });
      }
      folderId = rawFolderId;
    }

    const userId = authUser.userId;
    const db = await getDb();

    const bookmarkResult = db.exec(
      "SELECT id FROM bookmarks WHERE user_id = ? AND post_id = ?",
      [userId, postId]
    );
    if (bookmarkResult.length === 0 || bookmarkResult[0].values.length === 0) {
      return NextResponse.json({ error: "ブックマークが見つかりません" }, { status: 404 });
    }

    if (folderId !== null) {
      const folderResult = db.exec(
        "SELECT id FROM bookmark_folders WHERE id = ? AND user_id = ?",
        [folderId, userId]
      );
      if (folderResult.length === 0 || folderResult[0].values.length === 0) {
        return NextResponse.json({ error: "フォルダが見つかりません" }, { status: 404 });
      }
    }

    db.run("UPDATE bookmarks SET folder_id = ? WHERE user_id = ? AND post_id = ?", [
      folderId,
      userId,
      postId,
    ]);
    await saveDb();

    return NextResponse.json({ success: true, folderId });
  } catch (error) {
    console.error("Update bookmark folder error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
