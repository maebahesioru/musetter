import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireSelf } from "@/lib/middleware/selfAuth";
import { requireCSRF } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { purgePostChildren } from "@/lib/dbCleanup";
import { deleteUploadIfUnused } from "@/lib/uploadCleanup";
import { sanitizeContent, isValidPostContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { parseClientDateTime } from "@/lib/utils/date";

// 予約投稿一覧を取得
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("userId");
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  try {
    const db = await getDb();
    const posts = db.exec(`
      SELECT p.*, u.username, u.display_name, u.avatar_url
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.user_id = ? AND p.is_published = 0 AND p.scheduled_at IS NOT NULL
      ORDER BY p.scheduled_at ASC
    `, [parseInt(userId)]);

    if (posts.length === 0 || posts[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const columns = posts[0].columns;
    const result = posts[0].values.map((row) => {
      const obj: Record<string, unknown> = {};
      columns.forEach((col, i) => {
        obj[col] = row[i];
      });
      return obj;
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to fetch scheduled posts:", error);
    return NextResponse.json({ error: "Failed to fetch scheduled posts" }, { status: 500 });
  }
}

// 予約投稿を削除
export async function DELETE(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    const { userId, postId } = await readJsonSafe(request);
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (typeof postId !== "number" || !Number.isInteger(postId) || postId <= 0) {
      return NextResponse.json({ error: "postId が不正です" }, { status: 400 });
    }

    const db = await getDb();
    
    // 所有者確認
    const post = db.exec(
      "SELECT user_id, image_url FROM posts WHERE id = ? AND is_published = 0",
      [postId]
    );

    if (post.length === 0 || post[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    if (post[0].values[0][0] !== Number(userId)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const scheduledImageUrl =
      post[0].values[0][1] ? String(post[0].values[0][1]) : null;

    purgePostChildren(db, postId);
    db.run("DELETE FROM posts WHERE id = ?", [postId]);
    await saveDb();

    if (scheduledImageUrl) await deleteUploadIfUnused(db, scheduledImageUrl);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete scheduled post:", error);
    return NextResponse.json({ error: "Failed to delete scheduled post" }, { status: 500 });
  }
}

// 予約投稿を更新
export async function PUT(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    const { userId, postId, content, scheduledAt } = await readJsonSafe(request);
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (typeof postId !== "number" || !Number.isInteger(postId) || postId <= 0) {
      return NextResponse.json({ error: "postId が不正です" }, { status: 400 });
    }

    const db = await getDb();
    
    // 所有者確認
    const post = db.exec(
      "SELECT user_id FROM posts WHERE id = ? AND is_published = 0",
      [postId]
    );

    if (post.length === 0 || post[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    if (post[0].values[0][0] !== Number(userId)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const updates: string[] = [];
    const params: (string | number)[] = [];

    // 本文の型・長さを検証する（新規投稿と同じ規則。無検証だと長文や非文字列がそのまま保存される）
    if (content !== undefined) {
      if (typeof content !== "string") {
        return NextResponse.json({ error: "本文は文字列で指定してください" }, { status: 400 });
      }
      const sanitized = sanitizeContent(content);
      const maxPostLength = await getMaxPostLength();
      if (!isValidPostContent(sanitized, maxPostLength)) {
        return NextResponse.json({ error: '本文は1〜' + maxPostLength + '文字である必要があります' }, { status: 400 });
      }
      updates.push("content = ?");
      params.push(sanitized);
    }

    // 予約日時の検証（新規投稿と同じ規則）
    if (scheduledAt !== undefined) {
      const scheduledDate = typeof scheduledAt === "string" ? parseClientDateTime(scheduledAt) : null;
      if (!scheduledDate) {
        return NextResponse.json({ error: "予約日時が不正です" }, { status: 400 });
      }
      const maxDate = new Date();
      maxDate.setFullYear(maxDate.getFullYear() + 3);
      if (scheduledDate <= new Date()) {
        return NextResponse.json({ error: "予約日時は現在より後である必要があります" }, { status: 400 });
      }
      if (scheduledDate > maxDate) {
        return NextResponse.json({ error: "予約は最大3年先までです" }, { status: 400 });
      }
      updates.push("scheduled_at = ?");
      params.push(scheduledDate.toISOString());
    }

    if (updates.length > 0) {
      params.push(postId);
      db.run(`UPDATE posts SET ${updates.join(", ")} WHERE id = ?`, params);
      await saveDb();
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to update scheduled post:", error);
    return NextResponse.json({ error: "Failed to update scheduled post" }, { status: 500 });
  }
}
