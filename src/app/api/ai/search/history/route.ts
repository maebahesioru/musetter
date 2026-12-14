import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { rows } from "@/lib/aiOps";

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const history = rows(db, "SELECT id, query, created_at FROM search_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 50", [auth.userId]);
  return NextResponse.json({ history });
}
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "write", 60);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const query = typeof body.query === "string" ? body.query.trim().slice(0, 200) : "";
  if (!query) return aiError("query が必要です", 400);
  const db = await getDb();
  db.run("DELETE FROM search_history WHERE user_id = ? AND query = ?", [auth.userId, query]);
  db.run("INSERT INTO search_history (user_id, query) VALUES (?, ?)", [auth.userId, query]);
  await saveDb();
  return NextResponse.json({ saved: true, query }, { status: 201 });
}
// { id? } なしで全削除
export async function DELETE(request: NextRequest) {
  const auth = await requireAi(request, "write", 60);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const db = await getDb();
  if (typeof body.id === "number") db.run("DELETE FROM search_history WHERE id = ? AND user_id = ?", [body.id, auth.userId]);
  else db.run("DELETE FROM search_history WHERE user_id = ?", [auth.userId]);
  await saveDb();
  return NextResponse.json({ deleted: true });
}
