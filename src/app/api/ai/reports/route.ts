import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, resolveUserId, clampLimit, clampOffset } from "@/lib/aiAuth";
import { sanitizeContent } from "@/lib/sanitize";
import { rows, one } from "@/lib/aiOps";

// 通報 { post_id?, user?, reason, description? }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "report", 10);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const reason = sanitizeContent(typeof body.reason === "string" ? body.reason : "").trim().slice(0, 200);
  if (!reason) return aiError("reason が必要です", 400);
  const postSpecified = body.post_id !== undefined && body.post_id !== null;
  const userSpecified = body.user !== undefined && body.user !== null && body.user !== "";
  if (!postSpecified && !userSpecified) return aiError("post_id か user のどちらかが必要です", 400);
  let postId: number | null = null;
  if (postSpecified) {
    if (typeof body.post_id !== "number" || !Number.isInteger(body.post_id) || body.post_id <= 0) {
      return aiError("post_id が不正です", 400);
    }
    postId = body.post_id;
  }
  let userId: number | null = null;
  if (userSpecified) {
    if (typeof body.user !== "string" && typeof body.user !== "number") return aiError("user が不正です", 400);
    userId = await resolveUserId(String(body.user));
    if (!userId) return aiError("通報対象のユーザーが見つかりません", 404);
  }
  if (userId === auth.userId) return aiError("自分自身を通報することはできません", 400);
  const db = await getDb();
  if (postId !== null) {
    const post = one(db, "SELECT user_id FROM posts WHERE id = ?", [postId]);
    if (!post) return aiError("通報対象の投稿が見つかりません", 404);
    if (Number(post.user_id) === auth.userId) return aiError("自分の投稿を通報することはできません", 400);
  }
  db.run("INSERT INTO reports (reporter_id, reported_user_id, reported_post_id, reason, description) VALUES (?, ?, ?, ?, ?)",
    [auth.userId, userId, postId, reason, typeof body.description === "string" ? sanitizeContent(body.description).slice(0, 1000) : null]);
  const id = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  await saveDb();
  return NextResponse.json({ report: { id, status: "pending" } }, { status: 201 });
}
// 自分の通報一覧
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const { searchParams } = new URL(request.url);
  const reports = rows(db, "SELECT id, reported_user_id, reported_post_id, reason, status, created_at FROM reports WHERE reporter_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
    [auth.userId, clampLimit(searchParams.get("limit"), 100, 200), clampOffset(searchParams.get("offset"))]);
  return NextResponse.json({ reports });
}
