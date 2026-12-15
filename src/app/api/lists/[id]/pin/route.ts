import { acquireKeyedLock } from '@/lib/locks';
import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireSelf } from "@/lib/middleware/selfAuth";
import { requireCSRF } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { parseStrictId } from "@/lib/queryParams";
import { canViewUserContent } from "@/lib/privacy";

// リストをピン留め
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    const { id } = await params;
    const { userId } = await readJsonSafe(request);
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();
    const listId = parseStrictId(id);
    if (listId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    // リストが存在し、非公開リストは所有者だけがピン留めできる
    const listCheck = db.exec("SELECT id, user_id, is_private FROM lists WHERE id = ?", [listId]);
    if (listCheck.length === 0 || listCheck[0].values.length === 0) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }
    const listRow = listCheck[0].values[0];
    if (Number(listRow[2]) === 1 && Number(listRow[1]) !== Number(userId)) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }
    // 所有者のコンテンツが見えない場合（ブロック/停止/鍵アカ非フォロワー）はピン留めできない。自分のリストは例外
    if (Number(listRow[1]) !== Number(userId) && !(await canViewUserContent(Number(userId), Number(listRow[1])))) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    const releasePinLock = await acquireKeyedLock('list-pin:' + userId);
    try {
    // 既にピン留めされているか確認
    const existing = db.exec(
      "SELECT id FROM list_pins WHERE list_id = ? AND user_id = ?",
      [listId, userId]
    );

    if (existing.length > 0 && existing[0].values.length > 0) {
      return NextResponse.json({ error: "Already pinned" }, { status: 400 });
    }

    // ピン留め数の制限（最大5つ）
    const pinCount = db.exec(
      "SELECT COUNT(*) FROM list_pins WHERE user_id = ?",
      [userId]
    );
    if (pinCount.length > 0 && (pinCount[0].values[0][0] as number) >= 5) {
      return NextResponse.json({ error: "Maximum 5 lists can be pinned" }, { status: 400 });
    }

    db.run(
      "INSERT INTO list_pins (list_id, user_id) VALUES (?, ?)",
      [listId, userId]
    );

    await saveDb();

    return NextResponse.json({ message: "List pinned" });
    } finally {
      releasePinLock();
    }
  } catch (error) {
    console.error("Pin list error:", error);
    return NextResponse.json({ error: "Failed to pin list" }, { status: 500 });
  }
}

// ピン留めを解除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    const { id } = await params;
    const { userId } = await readJsonSafe(request);
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();
    const listId = parseStrictId(id);
    if (listId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    db.run(
      "DELETE FROM list_pins WHERE list_id = ? AND user_id = ?",
      [listId, userId]
    );

    await saveDb();

    return NextResponse.json({ message: "List unpinned" });
  } catch (error) {
    console.error("Unpin list error:", error);
    return NextResponse.json({ error: "Failed to unpin list" }, { status: 500 });
  }
}

// ピン留め状態を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json({ pinned: false });
    }

    const db = await getDb();
    const listId = parseStrictId(id);
    if (listId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    const result = db.exec(
      "SELECT id FROM list_pins WHERE list_id = ? AND user_id = ?",
      [listId, parseInt(userId)]
    );

    return NextResponse.json({
      pinned: result.length > 0 && result[0].values.length > 0,
    });
  } catch (error) {
    console.error("Get pin status error:", error);
    return NextResponse.json({ error: "Failed to get pin status" }, { status: 500 });
  }
}
