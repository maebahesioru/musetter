import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { parseId, toggleRelation, one } from "@/lib/aiOps";
import { canInteractWithComment } from "@/lib/privacy";

async function handle(request: NextRequest, params: Promise<{ id: string }>, add: boolean) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("コメントIDが不正です", 400);
  const db = await getDb();
  if (!one(db, "SELECT id FROM comments WHERE id = ?", [id])) return aiError("コメントが見つかりません", 404);
  if (add && !(await canInteractWithComment(auth.userId, id))) return aiError("このコメントには反応できません", 403);
  const changed = await toggleRelation({ table: "comment_bookmarks", userId: auth.userId, targetColumn: "comment_id", targetId: id, add });
  return NextResponse.json({ comment_id: id, active: add, changed });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, true); }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, false); }
