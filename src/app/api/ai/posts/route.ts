import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { createPost } from "@/lib/models/post";
import { createNotification } from "@/lib/models/notification";
import { sanitizeContent, isValidPostContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { invalidateTrendsCache } from "@/lib/trendsCache";
import { withBadges } from "@/lib/aiSerialize";

// 投稿作成。{ content, quote_post_id? }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "post", 20);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "");
  const maxLength = await getMaxPostLength();
  if (!isValidPostContent(content, maxLength)) {
    return aiError(`content は1〜${maxLength}文字にしてください`, 400);
  }
  const quotePostId = typeof body.quote_post_id === "number" && body.quote_post_id > 0 ? body.quote_post_id : undefined;
  try {
    const post = await createPost(auth.userId, content, undefined, undefined, quotePostId);
    invalidateTrendsCache();
    const db = await getDb();
    // メンション通知
    const mentions = [...new Set((content.match(/@([A-Za-z0-9_]{1,30})/g) || []).map((m) => m.slice(1).toLowerCase()))].slice(0, 10);
    for (const name of mentions) {
      const r = db.exec("SELECT id FROM users WHERE lower(username) = ? LIMIT 1", [name]);
      if (r.length && r[0].values.length) {
        const target = Number(r[0].values[0][0]);
        if (target !== auth.userId) await createNotification(target, auth.userId, "mention", post.id);
      }
    }
    if (quotePostId) {
      const r = db.exec("SELECT user_id FROM posts WHERE id = ?", [quotePostId]);
      if (r.length && r[0].values.length) {
        const target = Number(r[0].values[0][0]);
        if (target !== auth.userId) await createNotification(target, auth.userId, "quote", post.id);
      }
    }
    const [serialized] = await withBadges([post]);
    return NextResponse.json({ post: serialized }, { status: 201 });
  } catch (error) {
    return aiError(error instanceof Error ? error.message : "投稿に失敗しました", 400);
  }
}
