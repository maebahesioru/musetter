import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser } from "@/lib/aiSerialize";
import { parseId, one } from "@/lib/aiOps";

// 自分の投稿を閲覧したMuse一覧（UIのエンゲージメントモーダル相当。本人のみ）
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const db = await getDb();
  const post = one(db, "SELECT user_id FROM posts WHERE id = ?", [postId]);
  if (!post) return aiError("投稿が見つかりません", 404);
  if (Number(post.user_id) !== auth.userId) return aiError("自分の投稿のみ閲覧者一覧を取得できます", 403);
  const r = db.exec(
    `SELECT ${PUBLIC_USER_COLUMNS.split(", ").map((c) => "u." + c).join(", ")},
            MAX(pv.viewed_at) AS last_viewed_at, COUNT(*) AS view_count
     FROM post_views pv JOIN users u ON u.id = pv.viewer_user_id
     WHERE pv.post_id = ?
       AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ? AND b.blocked_user_id = u.id) OR (b.user_id = u.id AND b.blocked_user_id = ?))
     GROUP BY pv.viewer_user_id ORDER BY last_viewed_at DESC, MAX(pv.id) DESC, pv.viewer_user_id DESC LIMIT ? OFFSET ?`,
    [postId, auth.userId, auth.userId,
     clampLimit(new URL(request.url).searchParams.get("limit"), 50, 200),
     clampOffset(new URL(request.url).searchParams.get("offset"))]);
  const users = r.length ? r[0].values.map((row) => ({ ...(publicUser(row, r[0].columns) as object), last_viewed_at: row[row.length-2], view_count: Number(row[row.length-1]) })) : [];
  const tc = db.exec(`SELECT COUNT(DISTINCT pv.viewer_user_id) FROM post_views pv JOIN users u ON u.id = pv.viewer_user_id WHERE pv.post_id = ?
       AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ? AND b.blocked_user_id = u.id) OR (b.user_id = u.id AND b.blocked_user_id = ?))`, [postId, auth.userId, auth.userId]);
  const total = tc.length && tc[0].values.length ? Number(tc[0].values[0][0]) : users.length;
  return NextResponse.json({ users, count: total, total_count: total, page_count: users.length });
}
