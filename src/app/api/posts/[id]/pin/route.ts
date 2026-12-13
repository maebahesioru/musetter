import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireSelf } from "@/lib/middleware/selfAuth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { parseStrictId } from "@/lib/queryParams";
import { requireCSRF } from "@/lib/middleware/auth";

// プロフィールに固定
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const csrfError = requireCSRF(request); if (csrfError) return csrfError; }
    const { id } = await params;
    const postId = parseStrictId(id);
    if (postId === null) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }
    const { userId } = await readJsonSafe(request);
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();

    // 投稿の所有者確認
    const post = db.exec("SELECT user_id FROM posts WHERE id = ?", [postId]);
    if (post.length === 0 || post[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    if (post[0].values[0][0] !== Number(userId)) {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 });
    }

    // 既存の固定を解除
    db.run("UPDATE posts SET is_pinned = 0 WHERE user_id = ?", [Number(userId)]);

    // 新しい投稿を固定
    db.run("UPDATE posts SET is_pinned = 1 WHERE id = ? AND user_id = ?", [postId, Number(userId)]);

    // sql.js はメモリ上で動くので、明示的に保存しないと再起動で固定が消える
    await saveDb();

    return NextResponse.json({ success: true, pinned: true });
  } catch (error) {
    console.error("Pin error:", error);
    return NextResponse.json({ error: "Failed to pin post" }, { status: 500 });
  }
}

// 固定解除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const csrfError = requireCSRF(request); if (csrfError) return csrfError; }
    const { id } = await params;
    const postId = parseStrictId(id);
    if (postId === null) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }
    const { userId } = await readJsonSafe(request);
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();

    db.run("UPDATE posts SET is_pinned = 0 WHERE id = ? AND user_id = ?", [postId, Number(userId)]);

    await saveDb();

    return NextResponse.json({ success: true, pinned: false });
  } catch (error) {
    console.error("Unpin error:", error);
    return NextResponse.json({ error: "Failed to unpin post" }, { status: 500 });
  }
}
