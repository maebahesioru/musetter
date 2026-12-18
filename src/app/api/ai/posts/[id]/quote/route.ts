import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { createPost } from "@/lib/models/post";
import { createNotification } from "@/lib/models/notification";
import { getPollByPostId } from "@/lib/models/poll";
import { withBadges } from "@/lib/aiSerialize";
import { invalidateTrendsCache } from "@/lib/trendsCache";
import { parseAiPostInput } from "@/lib/aiPostInput";
import { rewardPostCreated } from "@/lib/models/rewards";
import { parseId, requirePost, notFound } from "@/lib/aiOps";
import { canInteractWithPost } from "@/lib/privacy";

// 引用投稿（画像・投票・予約も可）
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "post", 20);
  if (!isAiAuth(auth)) return auth;
  const quotePostId = parseId((await params).id);
  if (!quotePostId) return aiError("投稿IDが不正です", 400);
  const target = await requirePost(quotePostId);
  if (!target) return notFound();
  if (!(await canInteractWithPost(auth.userId, quotePostId))) return aiError("この投稿は引用できません", 403);
  const body = await readJson(request);
  const input = await parseAiPostInput(body, { allowEmptyContent: true, userId: auth.userId });
  if (input instanceof NextResponse) return input;
  try {
    const post = await createPost(auth.userId, input.content, input.imageUrl, input.poll, quotePostId, input.scheduledAt, input.imageAlt, input.silentQuote);
    if (input.replySetting !== "everyone") {
      const db = await getDb();
      db.run("UPDATE posts SET reply_setting = ? WHERE id = ?", [input.replySetting, post.id]);
      await saveDb();
    }
    invalidateTrendsCache();
    // 引用投稿も通常投稿と同じ報酬（投稿作成・1日最初の投稿・投票作成）
    if (!input.scheduledAt) await rewardPostCreated(auth.userId, post.id, !!input.poll);
    const authorId = Number(target.user_id);
    if (!input.scheduledAt && !input.silentQuote && authorId !== auth.userId) {
      await createNotification(authorId, auth.userId, "quote", post.id);
    }
    const [serialized] = await withBadges([post]);
    const poll = input.poll ? await getPollByPostId(post.id, auth.userId) : null;
    return NextResponse.json({ post: serialized, poll, scheduled: !!input.scheduledAt }, { status: 201 });
  } catch (error) {
    return aiError(error instanceof Error ? error.message : "引用に失敗しました", 400);
  }
}
