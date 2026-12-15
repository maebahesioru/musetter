import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { withBadges } from "@/lib/aiSerialize";
import type { PostWithUser } from "@/lib/models/post";
import { rows, one, POST_SELECT } from "@/lib/aiOps";
import { visiblePostSql, visibleAuthorSql } from "@/lib/privacy";

// ブックマーク一覧 ?folder_id=
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const folderId = searchParams.get("folder_id");
  const db = await getDb();
  if (folderId !== null) {
    if (!/^[0-9]+$/.test(folderId) || Number(folderId) <= 0) return aiError("folder_id が不正です", 400);
    if (!one(db, "SELECT id FROM bookmark_folders WHERE id = ? AND user_id = ?", [Number(folderId), auth.userId])) {
      return aiError("フォルダが見つかりません", 404);
    }
  }
  const posts = rows(db,
    `SELECT ${POST_SELECT}, b.folder_id, b.created_at AS bookmarked_at
     FROM bookmarks b JOIN posts p ON p.id = b.post_id JOIN users u ON u.id = p.user_id
     WHERE b.user_id = ? AND ${visiblePostSql("p", "u", auth.userId)} ${folderId ? "AND b.folder_id = ?" : ""}
     ORDER BY b.created_at DESC, b.post_id DESC LIMIT ? OFFSET ?`,
    folderId ? [auth.userId, Number(folderId), clampLimit(searchParams.get("limit"), 20, 100), clampOffset(searchParams.get("offset"))]
             : [auth.userId, clampLimit(searchParams.get("limit"), 20, 100), clampOffset(searchParams.get("offset"))]);
  const commentBookmarks = rows(db,
    `SELECT c.id, c.user_id, c.post_id, c.post_id AS parent_post_id, c.content, c.image_url,
            c.likes_count, c.retweets_count, c.views_count, c.created_at,
            cb.created_at AS bookmarked_at, u.username, u.display_name, u.avatar_url
     FROM comment_bookmarks cb JOIN comments c ON c.id = cb.comment_id JOIN users u ON u.id = c.user_id
     JOIN posts p ON p.id = c.post_id JOIN users pu ON pu.id = p.user_id
     WHERE cb.user_id = ? AND ${visibleAuthorSql("u", auth.userId)}
       AND (p.is_published = 1 OR p.is_published IS NULL OR p.user_id = ${auth.userId})
       AND ${visibleAuthorSql("pu", auth.userId)}
     ORDER BY cb.created_at DESC, cb.comment_id DESC LIMIT ? OFFSET ?`,
    [auth.userId, clampLimit(searchParams.get("comment_limit"), 50, 200), clampOffset(searchParams.get("comment_offset"))]);
  return NextResponse.json({ posts: await withBadges(posts as unknown as PostWithUser[]), comment_bookmarks: commentBookmarks });
}
