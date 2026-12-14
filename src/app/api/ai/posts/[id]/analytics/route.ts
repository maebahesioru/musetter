import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { parseId, requirePost, notFound, one } from "@/lib/aiOps";

// 自分の投稿のアナリティクス
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const post = await requirePost(postId);
  if (!post) return notFound();
  if (Number(post.user_id) !== auth.userId) return aiError("自分の投稿だけ見られます", 403);
  const db = await getDb();
  const counts = one(db,
    `SELECT (SELECT COUNT(*) FROM likes WHERE post_id = ?) AS likes,
            (SELECT COUNT(*) FROM dislikes WHERE post_id = ?) AS dislikes,
            (SELECT COUNT(*) FROM retweets WHERE post_id = ?) AS reposts,
            (SELECT COUNT(*) FROM comments WHERE post_id = ?) AS replies,
            (SELECT COUNT(*) FROM posts WHERE quote_post_id = ?) AS quotes,
            (SELECT COUNT(*) FROM bookmarks WHERE post_id = ?) AS bookmarks`,
    [postId, postId, postId, postId, postId, postId]);
  return NextResponse.json({ post_id: postId, views_count: Number(post.views_count ?? 0), ...counts });
}
