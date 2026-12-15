import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser, userDecorationSql } from "@/lib/aiSerialize";
import { visibleUserListSql, getPostVisibilityForViewer } from "@/lib/privacy";
import { parseId } from "@/lib/aiOps";

// この投稿にリポストしたMuse一覧（?sort=relevant 既定=フォロー中優先 / latest=新着順。UI retweet/users 相当）
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const db = await getDb();
  const vis = await getPostVisibilityForViewer(auth.userId, postId);
  if (!vis.exists || !vis.visible) return aiError("投稿が見つかりません", 404);
  const { searchParams } = new URL(request.url);
  const sort = searchParams.get("sort") === "latest" ? "latest" : "relevant";
  const orderClause = sort === "latest"
    ? "t.created_at DESC, t.user_id DESC"
    : "CASE WHEN EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id) THEN 0 ELSE 1 END, t.created_at DESC, t.user_id DESC";
  const args: number[] = sort === "latest" ? [postId] : [postId, auth.userId];
  args.push(clampLimit(searchParams.get("limit"), 50, 200), clampOffset(searchParams.get("offset")));
  const r = db.exec(
    `SELECT ${PUBLIC_USER_COLUMNS.split(", ").map((c) => "u." + c).join(", ") + ", " + userDecorationSql("u")} FROM retweets t JOIN users u ON u.id = t.user_id
     WHERE t.post_id = ? AND ${visibleUserListSql("u", auth.userId)} ORDER BY ${orderClause} LIMIT ? OFFSET ?`,
    args);
  const users = r.length ? r[0].values.map((row) => publicUser(row, r[0].columns)) : [];
  const tc = db.exec(`SELECT COUNT(*) FROM retweets t JOIN users u ON u.id = t.user_id WHERE t.post_id = ? AND ${visibleUserListSql("u", auth.userId)}`, [postId]);
  const total = tc.length && tc[0].values.length ? Number(tc[0].values[0][0]) : users.length;
  return NextResponse.json({ users, count: total, total_count: total, page_count: users.length });
}
