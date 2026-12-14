import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { parseId, requirePost, notFound, toggleRelation, one } from "@/lib/aiOps";

async function handle(request: NextRequest, params: Promise<{ id: string }>, add: boolean) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  if (!(await requirePost(postId))) return notFound();
  const changed = await toggleRelation({ table: "dislikes", userId: auth.userId, targetColumn: "post_id", targetId: postId, add, countTable: "posts", countColumn: "dislikes_count" });
  const db = await getDb();
  const row = one(db, "SELECT dislikes_count AS c FROM posts WHERE id = ?", [postId]);
  return NextResponse.json({ post_id: postId, disliked: add, changed, dislikes_count: Number(row?.c ?? 0) });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, true); }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, false); }
