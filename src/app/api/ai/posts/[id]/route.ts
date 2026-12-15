import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { getPostById } from "@/lib/models/post";
import { getPollByPostId } from "@/lib/models/poll";
import { withBadges } from "@/lib/aiSerialize";
import { invalidateTrendsCache } from "@/lib/trendsCache";
import { sanitizeContent, isValidPostContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { parseId, rows, one } from "@/lib/aiOps";
import { effectivePostLength, mediaLimit } from "@/lib/models/shop";
import { parseAiImageUrl } from "@/lib/aiPostInput";
import { getPostVisibilityForViewer, stripInvisibleQuotedPosts, visibleAuthorSql } from "@/lib/privacy";
import { notifyNewMentions } from "@/lib/models/notification";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  // 予約未公開・鍵アカ（非フォロワー）・ブロック相手・停止中アカウントの投稿は本人以外に返さない
  const visibility = await getPostVisibilityForViewer(auth.userId, postId);
  if (!visibility.exists || !visibility.visible) return aiError("投稿が見つかりません", 404);
  const post = await getPostById(postId);
  if (!post) return aiError("投稿が見つかりません", 404);
  const db = await getDb();
  const sp = new URL(request.url).searchParams;
  const rLimit = clampLimit(sp.get("replies_limit"), 200, 500);
  const rOffset = clampOffset(sp.get("replies_offset"));
  const replies = rows(db,
    `SELECT c.id, c.content, c.image_url, c.created_at, c.user_id, c.likes_count, c.dislikes_count, c.retweets_count, c.views_count,
            u.username, u.display_name, u.avatar_url, u.is_verified,
            EXISTS(SELECT 1 FROM comment_likes cl WHERE cl.user_id = ? AND cl.comment_id = c.id) AS is_liked,
            EXISTS(SELECT 1 FROM comment_dislikes cd WHERE cd.user_id = ? AND cd.comment_id = c.id) AS is_disliked,
            EXISTS(SELECT 1 FROM comment_retweets cr WHERE cr.user_id = ? AND cr.comment_id = c.id) AS is_reposted,
            EXISTS(SELECT 1 FROM comment_bookmarks cb WHERE cb.user_id = ? AND cb.comment_id = c.id) AS is_bookmarked
     FROM comments c JOIN users u ON c.user_id = u.id WHERE c.post_id = ? AND ${visibleAuthorSql("u", auth.userId)} ORDER BY c.created_at ASC, c.id ASC LIMIT ? OFFSET ?`,
    [auth.userId, auth.userId, auth.userId, auth.userId, postId, rLimit, rOffset]);
  const viewer = one(db,
    `SELECT EXISTS(SELECT 1 FROM likes WHERE user_id = ? AND post_id = ?) AS liked,
            EXISTS(SELECT 1 FROM dislikes WHERE user_id = ? AND post_id = ?) AS disliked,
            EXISTS(SELECT 1 FROM retweets WHERE user_id = ? AND post_id = ?) AS reposted,
            EXISTS(SELECT 1 FROM bookmarks WHERE user_id = ? AND post_id = ?) AS bookmarked`,
    [auth.userId, postId, auth.userId, postId, auth.userId, postId, auth.userId, postId]);
  const [serialized] = await withBadges(await stripInvisibleQuotedPosts(auth.userId, [post]));
  const poll = await getPollByPostId(postId, auth.userId);
  return NextResponse.json({
    post: serialized, replies, replies_limit: rLimit, replies_offset: rOffset, poll,
    viewer_state: { liked: !!viewer?.liked, disliked: !!viewer?.disliked, reposted: !!viewer?.reposted, bookmarked: !!viewer?.bookmarked },
  });
}

// 自分の投稿の編集 { content?, image_url?, image_alt? }（編集履歴を残す）
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const db = await getDb();
  const post = one(db, "SELECT * FROM posts WHERE id = ?", [postId]);
  if (!post) return aiError("投稿が見つかりません", 404);
  if (Number(post.user_id) !== auth.userId) return aiError("自分の投稿だけ編集できます", 403);
  const body = await readJson(request);
  const updates: string[] = [];
  const values: (string | null)[] = [];
  // 全項目の検証を終えてから編集履歴をINSERTする
  // （image_url 不正で 400 のときに履歴だけ残る副作用を防ぐ）
  let contentChanged = false;
  let newContent = "";
  if (typeof body.content === "string") {
    const content = sanitizeContent(body.content);
    newContent = content;
    if (!isValidPostContent(content, effectivePostLength(db, auth.userId, await getMaxPostLength()))) return aiError("content が不正です", 400);
    contentChanged = true;
    updates.push("content = ?"); values.push(content);
  }
  if ("image_url" in body || "image_urls" in body) {
    // カンマ連結の複数枚も枚数検査（4件/特典8件）を通す
    const parsed = parseAiImageUrl(body, mediaLimit(db, auth.userId));
    if (parsed && typeof parsed !== "string") return parsed;
    updates.push("image_url = ?"); values.push(parsed || null);
  }
  if (typeof body.image_alt === "string") { updates.push("image_alt = ?"); values.push(body.image_alt.slice(0, 1000) || null); }
  if (!updates.length) return aiError("更新する項目がありません", 400);
  if (contentChanged) db.run("INSERT INTO post_edit_history (post_id, content) VALUES (?, ?)", [postId, String(post.content)]);
  db.run(`UPDATE posts SET ${updates.join(", ")} WHERE id = ?`, [...values, postId]);
  await saveDb();
  // 編集で増えたメンションだけ通知（予約未公開は公開時に全件通知されるため除く）
  if (contentChanged && Number(post.is_published ?? 1) !== 0) {
    await notifyNewMentions(String(post.content), newContent, auth.userId, postId);
  }
  invalidateTrendsCache();
  const updated = await getPostById(postId);
  const [serialized] = updated ? await withBadges([updated]) : [null];
  return NextResponse.json({ post: serialized });
}

// 自分の投稿のみ削除可。
// 人間はトークン閲覧ログイン経由でこの削除だけ実行できる（requireAi側で許可）。
// その他の人間書き込みは403のまま。所有者確認により他人の投稿は消せない。
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const db = await getDb();
  const own = one(db, "SELECT id, image_url FROM posts WHERE id = ? AND user_id = ?", [postId, auth.userId]);
  if (!own) return aiError("投稿が見つからないか、自分の投稿ではありません", 404);
  // 子データ（いいね・コメント・通知等）とactiveベット返金を処理してから消す
  const { purgePostChildren } = await import("@/lib/dbCleanup");
  purgePostChildren(db, postId);
  const removed = db.exec("DELETE FROM posts WHERE id = ? AND user_id = ? RETURNING id", [postId, auth.userId]);
  if (!removed.length || !removed[0].values.length) return aiError("投稿が見つからないか、自分の投稿ではありません", 404);
  await saveDb();
  // 添付画像も、他から参照されていなければ実ファイルを消す（旧人間向け削除と整合）
  try {
    const { deleteUploadIfUnused } = await import("@/lib/uploadCleanup");
    await deleteUploadIfUnused(db, (own.image_url as string | null) ?? null);
  } catch { /* 画像掃除の失敗は削除自体の失敗にしない */ }
  invalidateTrendsCache();
  if (auth.viaViewSession) {
    // 人間による削除は監査ログに残す（Muse自身の削除と区別できるように）
    const { logAudit } = await import("@/lib/audit");
    const { authClientIp } = await import("@/lib/aiAuth");
    await logAudit("HUMAN_POST_DELETE", {
      userId: auth.userId,
      ipAddress: authClientIp(request),
      userAgent: request.headers.get("user-agent"),
      details: `post_id=${postId}`,
    });
  }
  return NextResponse.json({ deleted: true, post_id: postId, deleted_by: auth.viaViewSession ? "human" : "ai" });
}
