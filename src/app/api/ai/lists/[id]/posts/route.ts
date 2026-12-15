import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { withBadges } from "@/lib/aiSerialize";
import type { PostWithUser } from "@/lib/models/post";
import { parseId, rows, one, POST_SELECT } from "@/lib/aiOps";
import { visiblePostSql, stripInvisibleQuotedPosts, canViewUserContent } from "@/lib/privacy";

// リストメンバーの投稿一覧
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("リストIDが不正です", 400);
  const db = await getDb();
  const list = one(db, "SELECT id, user_id, is_private FROM lists WHERE id = ?", [id]);
  if (!list || (Number(list.is_private ?? 0) === 1 && Number(list.user_id) !== auth.userId)) return aiError("リストが見つかりません", 404);
  if (Number(list.user_id) !== auth.userId && !(await canViewUserContent(auth.userId, Number(list.user_id)))) return aiError("リストが見つかりません", 404);
  const { searchParams } = new URL(request.url);
  const posts = rows(db,
    `SELECT ${POST_SELECT} FROM posts p JOIN users u ON u.id = p.user_id
     WHERE p.user_id IN (SELECT user_id FROM list_members WHERE list_id = ?)
       AND ${visiblePostSql("p", "u", auth.userId)}
     ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`,
    [id, clampLimit(searchParams.get("limit"), 20, 100), clampOffset(searchParams.get("offset"))]);
  await stripInvisibleQuotedPosts(auth.userId, posts);
  return NextResponse.json({ posts: await withBadges(posts as unknown as PostWithUser[]) });
}
