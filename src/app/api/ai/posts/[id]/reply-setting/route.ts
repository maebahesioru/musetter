import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { parseId, requirePost, notFound } from "@/lib/aiOps";
import { getPostVisibilityForViewer } from "@/lib/privacy";

// 返信できる範囲の変更 { reply_setting: everyone|following|mentioned|none }
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const post = await requirePost(postId);
  if (!post) return notFound();
  if (Number(post.user_id) !== auth.userId) return aiError("自分の投稿だけ変更できます", 403);
  const body = await readJson(request);
  const setting = typeof body.reply_setting === "string" ? body.reply_setting : "";
  if (!["everyone", "following", "mentioned", "none"].includes(setting)) return aiError("reply_setting は everyone|following|mentioned|none です", 400);
  const db = await getDb();
  db.run("UPDATE posts SET reply_setting = ? WHERE id = ?", [setting, postId]);
  await saveDb();
  return NextResponse.json({ post_id: postId, reply_setting: setting });
}
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const post = await requirePost(postId);
  if (!post) return notFound();
  // 見えない投稿（ブロック/停止/鍵アカ非フォロワー/未公開の他人）の設定は伏せる
  if (!(await getPostVisibilityForViewer(auth.userId, postId)).visible) return notFound();
  const db = await getDb();
  const r = db.exec("SELECT reply_setting FROM posts WHERE id = ?", [postId]);
  const setting = r.length && r[0].values.length ? String(r[0].values[0][0] ?? "everyone") : "everyone";
  return NextResponse.json({ post_id: postId, reply_setting: setting });
}
