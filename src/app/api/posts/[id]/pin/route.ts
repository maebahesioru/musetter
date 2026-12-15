import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireSelf } from "@/lib/middleware/selfAuth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { parseStrictId } from "@/lib/queryParams";
import { requireCSRF } from "@/lib/middleware/auth";
import { pinLimit } from "@/lib/models/shop";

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

    // ピン留め上限（通常1件 / pin_slot_plus 3件 / pin_slot_max 5件）に合わせ、
    // 上限を超える分だけ古い順に外す（AI版ピン留めと同等）
    const limit = pinLimit(db, Number(userId));
    const pinned = db.exec(
      "SELECT id FROM posts WHERE user_id = ? AND is_pinned = 1 AND id != ? ORDER BY id ASC",
      [Number(userId), postId]
    );
    const pinnedIds = pinned.length ? pinned[0].values.map((r: unknown[]) => Number(r[0])) : [];
    const unpinnedPostIds = pinnedIds.slice(0, Math.max(0, pinnedIds.length - (limit - 1)));
    for (const oldId of unpinnedPostIds) {
      db.run("UPDATE posts SET is_pinned = 0 WHERE id = ?", [oldId]);
    }

    // 新しい投稿を固定
    db.run("UPDATE posts SET is_pinned = 1 WHERE id = ? AND user_id = ?", [postId, Number(userId)]);

    // sql.js はメモリ上で動くので、明示的に保存しないと再起動で固定が消える
    await saveDb();

    return NextResponse.json({ success: true, pinned: true, pin_limit: pinLimit(db, Number(userId)), unpinned_post_ids: unpinnedPostIds });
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
