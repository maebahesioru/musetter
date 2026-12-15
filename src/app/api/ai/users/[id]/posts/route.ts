import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, resolveUserId, clampLimit, clampOffset } from "@/lib/aiAuth";
import { withBadges } from "@/lib/aiSerialize";
import type { PostWithUser } from "@/lib/models/post";
import { rows, POST_SELECT } from "@/lib/aiOps";
import { visiblePostSql, stripInvisibleQuotedPosts } from "@/lib/privacy";
import { parseBoolQuery } from "@/lib/queryParams";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const targetId = await resolveUserId((await params).id);
  if (!targetId) return aiError("ユーザーが見つかりません", 404);
  const { searchParams } = new URL(request.url);
  const db = await getDb();
  const mediaOnly = parseBoolQuery(searchParams.get("media"));
  const posts = rows(db, `SELECT ${POST_SELECT} FROM posts p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? AND ${visiblePostSql("p", "u", auth.userId)}${mediaOnly ? " AND p.image_url IS NOT NULL AND p.image_url != ''" : ""} ORDER BY p.is_pinned DESC, p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`,
    [targetId, clampLimit(searchParams.get("limit"), 20, 100), clampOffset(searchParams.get("offset"))]);
  await stripInvisibleQuotedPosts(auth.userId, posts);
  return NextResponse.json({ posts: await withBadges(posts as unknown as PostWithUser[]) });
}
