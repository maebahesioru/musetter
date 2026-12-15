import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireSelf } from "@/lib/middleware/selfAuth";
import { requireCSRF } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { parseStrictId } from "@/lib/queryParams";
import { canViewUserContent } from "@/lib/privacy";

// リストをフォロー
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    const { id } = await params;
    const listId = parseStrictId(id);
    if (listId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { userId } = await readJsonSafe(request);
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    if (!Number.isInteger(listId) || listId <= 0) {
      return NextResponse.json({ error: "リストIDが不正です" }, { status: 400 });
    }

    const db = await getDb();

    // 非公開リストは所有者だけがフォローできる
    const listCheck = db.exec("SELECT id, user_id, is_private FROM lists WHERE id = ?", [listId]);
    if (listCheck.length === 0 || listCheck[0].values.length === 0) {
      return NextResponse.json({ error: "リストが見つかりません" }, { status: 404 });
    }
    const listRow = listCheck[0].values[0];
    if (Number(listRow[2]) === 1 && Number(listRow[1]) !== Number(userId)) {
      return NextResponse.json({ error: "リストが見つかりません" }, { status: 404 });
    }
    // 所有者のコンテンツが見えない場合（ブロック/停止/鍵アカ非フォロワー）はフォローできない。自分のリストは例外
    if (Number(listRow[1]) !== Number(userId) && !(await canViewUserContent(Number(userId), Number(listRow[1])))) {
      return NextResponse.json({ error: "リストが見つかりません" }, { status: 404 });
    }

    // 既にフォロー済みか確認
    const existing = db.exec(
      "SELECT id FROM list_followers WHERE list_id = ? AND user_id = ?",
      [listId, userId]
    );

    if (existing.length > 0 && existing[0].values.length > 0) {
      return NextResponse.json({ success: true, following: true });
    }

    db.run(
      "INSERT INTO list_followers (list_id, user_id) VALUES (?, ?)",
      [listId, userId]
    );

    await saveDb();

    return NextResponse.json({ success: true, following: true });
  } catch (error) {
    console.error("Follow list error:", error);
    return NextResponse.json({ error: "Failed to follow list" }, { status: 500 });
  }
}

// リストのフォロー解除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    const { id } = await params;
    const listId = parseStrictId(id);
    if (listId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { userId } = await readJsonSafe(request);
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    if (!Number.isInteger(listId) || listId <= 0) {
      return NextResponse.json({ error: "リストIDが不正です" }, { status: 400 });
    }

    const db = await getDb();

    const listCheck = db.exec("SELECT id FROM lists WHERE id = ?", [listId]);
    if (listCheck.length === 0 || listCheck[0].values.length === 0) {
      return NextResponse.json({ error: "リストが見つかりません" }, { status: 404 });
    }
    db.run(
      "DELETE FROM list_followers WHERE list_id = ? AND user_id = ?",
      [listId, userId]
    );

    await saveDb();

    return NextResponse.json({ success: true, following: false });
  } catch (error) {
    console.error("Unfollow list error:", error);
    return NextResponse.json({ error: "Failed to unfollow list" }, { status: 500 });
  }
}
