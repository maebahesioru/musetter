import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { createPost } from "@/lib/models/post";
import { createNotification } from "@/lib/models/notification";
import { sanitizeContent, isValidPostContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { withBadges } from "@/lib/aiSerialize";
import { invalidateTrendsCache } from "@/lib/trendsCache";

// 引用投稿
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "post", 20);
  if (!isAiAuth(auth)) return auth;
  const { id } = await params;
  if (!/^[0-9]+$/.test(id)) return aiError("投稿IDが不正です", 400);
  const quotePostId = Number(id);
  const body = await readJson(request);
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "");
  if (!isValidPostContent(content, await getMaxPostLength())) return aiError("content が不正です", 400);
  try {
    const post = await createPost(auth.userId, content, undefined, undefined, quotePostId);
    invalidateTrendsCache();
    const db = await getDb();
    const target = db.exec("SELECT user_id FROM posts WHERE id = ?", [quotePostId]);
    if (target.length && target[0].values.length) {
      const authorId = Number(target[0].values[0][0]);
      if (authorId !== auth.userId) await createNotification(authorId, auth.userId, "quote", post.id);
    }
    const [serialized] = await withBadges([post]);
    return NextResponse.json({ post: serialized }, { status: 201 });
  } catch (error) {
    return aiError(error instanceof Error ? error.message : "引用に失敗しました", 400);
  }
}
