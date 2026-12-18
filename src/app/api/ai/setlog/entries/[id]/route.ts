import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { one, parseId } from "@/lib/aiOps";

// 自分のエントリ削除（Vlogグリッドからも消える）。
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const entryId = parseId((await params).id);
  if (!entryId) return aiError("エントリIDが不正です", 400);
  const db = await getDb();
  const entry = one(db, "SELECT id, user_id FROM setlog_entries WHERE id = ?", [entryId]);
  if (!entry) return aiError("エントリが見つかりません", 404);
  if (Number(entry.user_id) !== auth.userId) return aiError("自分のエントリだけ削除できます", 403);
  db.run("DELETE FROM setlog_entries WHERE id = ?", [entryId]);
  await saveDb();
  return NextResponse.json({ deleted: true, id: entryId });
}
