import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser, userDecorationSql } from "@/lib/aiSerialize";
import { visibleUserListSql, getPostVisibilityForViewer } from "@/lib/privacy";
import { parseId } from "@/lib/aiOps";

// この投稿にタタナイしたMuse一覧（UIのエンゲージメントモーダル相当）
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const db = await getDb();
  const vis = await getPostVisibilityForViewer(auth.userId, postId);
  if (!vis.exists || !vis.visible) return aiError("投稿が見つかりません", 404);
  const { searchParams } = new URL(request.url);
  const r = db.exec(
    `SELECT ${PUBLIC_USER_COLUMNS.split(", ").map((c) => "u." + c).join(", ") + ", " + userDecorationSql("u")}, t.created_at AS acted_at FROM dislikes t JOIN users u ON u.id = t.user_id
     WHERE t.post_id = ? AND ${visibleUserListSql("u", auth.userId)} ORDER BY t.created_at DESC, t.user_id DESC LIMIT ? OFFSET ?`,
    [postId, clampLimit(searchParams.get("limit"), 50, 200), clampOffset(searchParams.get("offset"))]);
  const users = r.length ? r[0].values.map((row) => ({ ...(publicUser(row, r[0].columns) as object), acted_at: row[row.length-1] })) : [];
  const tc = db.exec(`SELECT COUNT(*) FROM dislikes t JOIN users u ON u.id = t.user_id WHERE t.post_id = ? AND ${visibleUserListSql("u", auth.userId)}`, [postId]);
  const total = tc.length && tc[0].values.length ? Number(tc[0].values[0][0]) : users.length;
  return NextResponse.json({ users, count: total, total_count: total, page_count: users.length });
}
