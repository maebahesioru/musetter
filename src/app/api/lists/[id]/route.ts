import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { parseStrictId } from "@/lib/queryParams";
import { canViewUserContent } from "@/lib/privacy";
import { deleteUploadIfUnused } from "@/lib/uploadCleanup";

// リスト詳細取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const listId = parseStrictId(id);

    if (listId === null) {
      return NextResponse.json({ error: "Invalid list ID" }, { status: 400 });
    }

    // 認証済みユーザーを取得（オプショナル）
    const authUser = await verifyAccessToken(request);

    const db = await getDb();

    const result = db.exec(
      `SELECT 
        l.id, l.name, l.description, l.is_private, l.cover_image_url, l.created_at,
        l.user_id, u.username, u.display_name, u.avatar_url,
        (SELECT COUNT(*) FROM list_members WHERE list_id = l.id) as member_count,
        (SELECT COUNT(*) FROM list_followers WHERE list_id = l.id) as follower_count
       FROM lists l
       JOIN users u ON l.user_id = u.id
       WHERE l.id = ?`,
      [listId]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    const row = result[0].values[0];
    const list = {
      id: row[0],
      name: row[1],
      description: row[2],
      is_private: row[3],
      cover_image_url: row[4],
      created_at: row[5],
      user_id: row[6],
      username: row[7],
      display_name: row[8],
      avatar_url: row[9],
      member_count: row[10],
      follower_count: row[11],
      is_owner: false,
      is_following: false,
      // 旧クライアント互換（camelCase）
      isOwner: false,
      isFollowing: false,
    };

    // 非公開リストの場合、認証トークンで所有者を検証
    if (list.is_private) {
      if (!authUser || authUser.userId !== list.user_id) {
        return NextResponse.json({ error: "This list is private" }, { status: 403 });
      }
    }

    // 公開リストでも、所有者が非公開アカウントならフォロワー以外には見せない。
    // ブロック関係にある相手のリストは存在自体を伏せる。
    if (!(await canViewUserContent(authUser?.userId ?? null, Number(list.user_id)))) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    // ユーザーがログインしている場合、追加情報を取得
    if (authUser) {
      const isOwner = authUser.userId === list.user_id;

      const followResult = db.exec(
        "SELECT id FROM list_followers WHERE list_id = ? AND user_id = ?",
        [listId, authUser.userId]
      );
      const isFollowing = followResult.length > 0 && followResult[0].values.length > 0;

      // フロント（ListHeader / ListInfo / ListContent）は snake_case を読むため両方返す
      list.is_owner = isOwner;
      list.is_following = isFollowing;
      list.isOwner = isOwner;
      list.isFollowing = isFollowing;
    }

    return NextResponse.json(list);
  } catch (error) {
    console.error("Get list error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// リスト更新
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const listId = parseStrictId(id);
    if (listId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const body = await readJsonSafe(request);
    const { userId, name, description, isPrivate, coverImageUrl } = body;

    if (listId === null) {
      return NextResponse.json({ error: "Invalid list ID" }, { status: 400 });
    }

    // 認証済みユーザーと一致するか確認
    if (!userId || Number(userId) !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const db = await getDb();

    // リストの所有者確認
    const listResult = db.exec(
      "SELECT user_id FROM lists WHERE id = ?",
      [listId]
    );

    if (listResult.length === 0 || listResult[0].values.length === 0) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    if (listResult[0].values[0][0] !== Number(userId)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    // 更新
    const updates: string[] = [];
    const values: (string | number | null)[] = [];

    if (name !== undefined) {
      if (typeof name !== "string" || name.trim().length === 0) {
        return NextResponse.json({ error: "Invalid name" }, { status: 400 });
      }
      updates.push("name = ?");
      values.push(name.trim().slice(0, 25));
    }
    if (description !== undefined) {
      if (description !== null && typeof description !== "string") {
        return NextResponse.json({ error: "Invalid description" }, { status: 400 });
      }
      updates.push("description = ?");
      values.push(description?.trim().slice(0, 100) || null);
    }
    if (isPrivate !== undefined) {
      if (typeof isPrivate !== "boolean") {
        return NextResponse.json({ error: "isPrivate は boolean で指定してください" }, { status: 400 });
      }
      updates.push("is_private = ?");
      values.push(isPrivate ? 1 : 0);
    }
    if (coverImageUrl !== undefined) {
      if (coverImageUrl !== null && coverImageUrl !== "") {
        if (typeof coverImageUrl !== "string") {
          return NextResponse.json({ error: "coverImageUrl は文字列で指定してください" }, { status: 400 });
        }
        const trimmedCover = coverImageUrl.trim();
        if (!trimmedCover.startsWith("/uploads/") && !trimmedCover.startsWith("/api/uploads/")) {
          return NextResponse.json({ error: "カバー画像のURLが不正です" }, { status: 400 });
        }
        updates.push("cover_image_url = ?");
        values.push(trimmedCover);
      } else {
        updates.push("cover_image_url = ?");
        values.push(null);
      }
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    values.push(listId);
    db.run(`UPDATE lists SET ${updates.join(", ")} WHERE id = ?`, values);

    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Update list error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// リスト削除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const listId = parseStrictId(id);
    if (listId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    // ボディの userId は任意。省略時はトークンのユーザーとして扱う（空ボディで 500 になっていた）。
    const body = await readJsonSafe(request);
    if (body.userId !== undefined && Number(body.userId) !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }
    const userId = authUser.userId;

    if (listId === null) {
      return NextResponse.json({ error: "Invalid list ID" }, { status: 400 });
    }

    const db = await getDb();

    // リストの所有者確認
    const listResult = db.exec(
      "SELECT user_id FROM lists WHERE id = ?",
      [listId]
    );

    if (listResult.length === 0 || listResult[0].values.length === 0) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    if (listResult[0].values[0][0] !== Number(userId)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    // カバー画像も、他から参照されていなければ実ファイルを消す
    const listCoverRows = db.exec("SELECT cover_image_url FROM lists WHERE id = ?", [listId]);
    const listCoverUrl =
      listCoverRows.length > 0 &&
      listCoverRows[0].values.length > 0 &&
      listCoverRows[0].values[0][0]
        ? String(listCoverRows[0].values[0][0])
        : null;

    // 関連データを削除
    db.run("DELETE FROM list_members WHERE list_id = ?", [listId]);
    db.run("DELETE FROM list_followers WHERE list_id = ?", [listId]);
    db.run("DELETE FROM list_pins WHERE list_id = ?", [listId]);
    db.run("DELETE FROM lists WHERE id = ?", [listId]);

    await saveDb();

    if (listCoverUrl) await deleteUploadIfUnused(db, listCoverUrl);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete list error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
