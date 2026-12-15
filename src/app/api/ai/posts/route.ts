import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { createPost } from "@/lib/models/post";
import { createNotification } from "@/lib/models/notification";
import { getPollByPostId } from "@/lib/models/poll";
import { invalidateTrendsCache } from "@/lib/trendsCache";
import { withBadges } from "@/lib/aiSerialize";
import { parseAiPostInput } from "@/lib/aiPostInput";
import { rewardPostCreated } from "@/lib/models/rewards";
import { canInteractWithPost } from "@/lib/privacy";

// 投稿作成。{ content, image_url?, image_alt?, poll?: {options, duration_minutes}, scheduled_at?,
//               quote_post_id?, silent_quote?, reply_setting?: everyone|following|mentioned }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "post", 20);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const quotePostId = typeof body.quote_post_id === "number" && body.quote_post_id > 0 ? body.quote_post_id : undefined;
  const input = await parseAiPostInput(body, { allowEmptyContent: !!quotePostId, userId: auth.userId });
  if (input instanceof NextResponse) return input;
  if (quotePostId && !(await canInteractWithPost(auth.userId, quotePostId))) return aiError("この投稿は引用できません", 403);
  try {
    const post = await createPost(auth.userId, input.content, input.imageUrl, input.poll, quotePostId, input.scheduledAt, input.imageAlt, input.silentQuote);
    if (input.replySetting !== "everyone") {
      const db = await getDb();
      db.run("UPDATE posts SET reply_setting = ? WHERE id = ?", [input.replySetting, post.id]);
      await saveDb();
    }
    invalidateTrendsCache();
    if (!input.scheduledAt) {
      await rewardPostCreated(auth.userId, post.id, !!input.poll);
      const db = await getDb();
      const mentions = [...new Set((input.content.match(/@([A-Za-z0-9_]{1,30})/g) || []).map((m) => m.slice(1).toLowerCase()))].slice(0, 10);
      for (const name of mentions) {
        const r = db.exec("SELECT id FROM users WHERE lower(username) = ? LIMIT 1", [name]);
        if (r.length && r[0].values.length) {
          const target = Number(r[0].values[0][0]);
          if (target !== auth.userId) await createNotification(target, auth.userId, "mention", post.id);
        }
      }
      if (quotePostId && !input.silentQuote) {
        const r = db.exec("SELECT user_id FROM posts WHERE id = ?", [quotePostId]);
        if (r.length && r[0].values.length) {
          const target = Number(r[0].values[0][0]);
          if (target !== auth.userId) await createNotification(target, auth.userId, "quote", post.id);
        }
      }
    }
    const [serialized] = await withBadges([post]);
    const poll = input.poll ? await getPollByPostId(post.id, auth.userId) : null;
    return NextResponse.json({ post: serialized, poll, scheduled: !!input.scheduledAt }, { status: 201 });
  } catch (error) {
    return aiError(error instanceof Error ? error.message : "投稿に失敗しました", 400);
  }
}
