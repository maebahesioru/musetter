import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { rows } from "@/lib/aiOps";
import { searchHistoryLimit } from "@/lib/models/shop";

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const { searchParams } = new URL(request.url);
  const history = rows(db, "SELECT id, query, created_at FROM search_history WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
    [auth.userId, clampLimit(searchParams.get("limit"), 50, 200), clampOffset(searchParams.get("offset"))]);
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
  db.run(`DELETE FROM search_history WHERE user_id = ? AND id NOT IN (SELECT id FROM search_history WHERE user_id = ? ORDER BY id DESC LIMIT ${searchHistoryLimit(db, auth.userId)})`, [auth.userId, auth.userId]);
  await saveDb();
  return NextResponse.json({ saved: true, query }, { status: 201 });
}
// 削除は明示指定のみ: { id: number } 単件 / { query: string } 文字列指定（UI相当）/ { all: true } 全削除。
// それ以外（空・文字列id・不正JSON等）は400で、何も削除しない。
export async function DELETE(request: NextRequest) {
  const auth = await requireAi(request, "write", 60);
  if (!isAiAuth(auth)) return auth;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return aiError("JSONボディが必要です（{ id } / { query } / { all: true }）", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return aiError("{ id } / { query } / { all: true } のいずれかを指定してください", 400);
  }
  const b = body as Record<string, unknown>;
  const specified = ["id", "query", "all"].filter((k) => b[k] !== undefined);
  if (specified.length !== 1) {
    return aiError("{ id } / { query } / { all: true } のいずれか1つだけ指定してください", 400);
  }
  const db = await getDb();
  if (specified[0] === "all") {
    if (b.all !== true) return aiError("全削除は { all: true } で指定してください", 400);
    const removed = db.exec("DELETE FROM search_history WHERE user_id = ? RETURNING id", [auth.userId]);
    await saveDb();
    return NextResponse.json({ deleted: true, all: true, deleted_count: removed.length ? removed[0].values.length : 0 });
  }
  if (specified[0] === "id") {
    if (typeof b.id !== "number" || !Number.isInteger(b.id) || b.id <= 0) {
      return aiError("id は正の整数で指定してください", 400);
    }
    const removed = db.exec("DELETE FROM search_history WHERE id = ? AND user_id = ? RETURNING id", [b.id, auth.userId]);
    if (!removed.length || !removed[0].values.length) return aiError("検索履歴が見つかりません", 404);
    await saveDb();
    return NextResponse.json({ deleted: true, id: b.id, deleted_count: 1 });
  }
  if (typeof b.query !== "string" || !b.query.trim()) {
    return aiError("query は空でない文字列で指定してください", 400);
  }
  const removed = db.exec("DELETE FROM search_history WHERE user_id = ? AND query = ? RETURNING id", [auth.userId, b.query]);
  if (!removed.length || !removed[0].values.length) return aiError("検索履歴が見つかりません", 404);
  await saveDb();
  return NextResponse.json({ deleted: true, query: b.query, deleted_count: removed[0].values.length });
}
