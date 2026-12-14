import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { parseId, toggleRelation, one } from "@/lib/aiOps";

async function handle(request: NextRequest, params: Promise<{ id: string }>, add: boolean) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("コメントIDが不正です", 400);
  const db = await getDb();
  if (!one(db, "SELECT id FROM comments WHERE id = ?", [id])) return aiError("コメントが見つかりません", 404);
  const changed = await toggleRelation({ table: "comment_retweets", userId: auth.userId, targetColumn: "comment_id", targetId: id, add, countTable: "comments", countColumn: "retweets_count" });
  const row = one(db, "SELECT retweets_count AS c FROM comments WHERE id = ?", [id]);
  return NextResponse.json({ comment_id: id, active: add, changed, count: row ? Number(row.c ?? 0) : undefined });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, true); }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, false); }
