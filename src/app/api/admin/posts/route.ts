import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAdmin } from "@/lib/middleware/adminAuth";
import { deleteUploadIfUnused } from "@/lib/uploadCleanup";
import { purgePostChildren, purgePostsByUser } from "@/lib/dbCleanup";
import { parseStrictId } from "@/lib/queryParams";
import { logAdminActivity } from "@/lib/adminActivityLog";

// 投稿一覧取得（検索・フィルター付き）
export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const userId = searchParams.get("userId");
    const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "50") || 50, 1), 100);

    const db = await getDb();
    let query = `
      SELECT p.id, p.user_id, p.content, p.image_url, p.created_at,
             u.username, u.display_name, u.avatar_url
      FROM posts p
      JOIN users u ON p.user_id = u.id
    `;
    const params: (string | number)[] = [];

    if (search) {
      query += " WHERE p.content LIKE ?";
      params.push(`%${search}%`);
    } else if (userId) {
      const filterUserId = parseStrictId(userId);
      if (filterUserId === null) {
        return NextResponse.json({ error: "ユーザーIDが不正です" }, { status: 400 });
      }
      query += " WHERE p.user_id = ?";
      params.push(filterUserId);
    }

    query += " ORDER BY p.created_at DESC LIMIT ?";
    params.push(limit);

    const result = db.exec(query, params);
    if (result.length === 0) return NextResponse.json([]);

    const posts = result[0].values.map((row) => ({
      id: row[0],
      user_id: row[1],
      content: row[2],
      image_url: row[3],
      created_at: row[4],
      username: row[5],
      display_name: row[6],
      avatar_url: row[7],
    }));

    return NextResponse.json(posts);
  } catch (error) {
    console.error("Get posts error:", error);
    return NextResponse.json({ error: "Failed to get posts" }, { status: 500 });
  }
}

// 投稿削除（単体・一括）
export async function DELETE(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const { searchParams } = new URL(request.url);
    const postId = searchParams.get("id");
    const userId = searchParams.get("userId");
    const deleteAll = searchParams.get("deleteAll");
    const contentPattern = searchParams.get("pattern");

    const db = await getDb();
    let deletedCount = 0;
    // 削除する投稿に添付されていた画像（後で参照が無ければ実ファイルも消す）
    const imageUrls: string[] = [];
    const collectImages = (rows: { values: unknown[][] }[] | undefined, index: number) => {
      if (!rows || rows.length === 0) return;
      for (const row of rows[0].values) {
        const value = row[index];
        if (typeof value === "string" && value) imageUrls.push(value);
      }
    };

    if (postId) {
      // 単体削除
      const postIdNum = parseStrictId(postId);
      if (postIdNum === null) {
        return NextResponse.json({ error: "投稿IDが不正です" }, { status: 400 });
      }
      collectImages(db.exec("SELECT image_url FROM posts WHERE id = ?", [postIdNum]), 0);
      purgePostChildren(db, postIdNum);
      // getRowsModified() は saveDb（db.export）で 0 にリセットされるため RETURNING で件数を受け取る
      const removed = db.exec("DELETE FROM posts WHERE id = ? RETURNING id", [postIdNum]);
      deletedCount = removed.length > 0 ? removed[0].values.length : 0;
    } else if (userId) {
      // ユーザーの全投稿削除
      const userIdNum = parseStrictId(userId);
      if (userIdNum === null) {
        return NextResponse.json({ error: "ユーザーIDが不正です" }, { status: 400 });
      }
      collectImages(db.exec("SELECT image_url FROM posts WHERE user_id = ?", [userIdNum]), 0);
      purgePostsByUser(db, userIdNum);
      const removed = db.exec("DELETE FROM posts WHERE user_id = ? RETURNING id", [userIdNum]);
      deletedCount = removed.length > 0 ? removed[0].values.length : 0;
    } else if (contentPattern) {
      // パターンマッチで一括削除（スパム対策）
      collectImages(db.exec("SELECT image_url FROM posts WHERE content LIKE ?", [`%${contentPattern}%`]), 0);
      const rows = db.exec("SELECT id FROM posts WHERE content LIKE ?", [`%${contentPattern}%`]);
      if (rows.length > 0) {
        for (const v of rows[0].values) purgePostChildren(db, Number(v[0]));
      }
      const removed = db.exec("DELETE FROM posts WHERE content LIKE ? RETURNING id", [`%${contentPattern}%`]);
      deletedCount = removed.length > 0 ? removed[0].values.length : 0;
    } else if (deleteAll === "true") {
      // 全投稿削除（危険）
      collectImages(db.exec("SELECT image_url FROM posts"), 0);
      const rows = db.exec("SELECT id FROM posts");
      if (rows.length > 0) {
        for (const v of rows[0].values) purgePostChildren(db, Number(v[0]));
      }
      const removed = db.exec("DELETE FROM posts RETURNING id");
      deletedCount = removed.length > 0 ? removed[0].values.length : 0;
    }

    await saveDb();
    for (const url of imageUrls) {
      await deleteUploadIfUnused(db, url);
    }
    await logAdminActivity(
      "POST_DELETE",
      "post",
      postId ? parseStrictId(postId) ?? undefined : undefined,
      `deleted=${deletedCount} (${postId ? "id=" + postId : userId ? "userId=" + userId : contentPattern ? "pattern=" + contentPattern : "deleteAll"})`
    );
    return NextResponse.json({ success: true, deletedCount, message: `${deletedCount}件の投稿を削除しました` });
  } catch (error) {
    console.error("Delete posts error:", error);
    return NextResponse.json({ error: "Failed to delete posts" }, { status: 500 });
  }
}
