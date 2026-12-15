import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { parseId, one } from "@/lib/aiOps";
import { canViewUserContent } from "@/lib/privacy";

async function handle(request: NextRequest, params: Promise<{ id: string }>, add: boolean) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("リストIDが不正です", 400);
  const db = await getDb();
  const list = one(db, "SELECT id, user_id, is_private FROM lists WHERE id = ?", [id]);
  if (!list || (Number(list.is_private ?? 0) === 1 && Number(list.user_id) !== auth.userId)) return aiError("リストが見つかりません", 404);
  if (Number(list.user_id) !== auth.userId && !(await canViewUserContent(auth.userId, Number(list.user_id)))) return aiError("リストが見つかりません", 404);
  const existing = one(db, "SELECT 1 AS x FROM list_pins WHERE list_id = ? AND user_id = ?", [id, auth.userId]);
  let changed = false;
  if (add && !existing) { db.run("INSERT INTO list_pins (list_id, user_id) VALUES (?, ?)", [id, auth.userId]); changed = true; }
  else if (!add && existing) { db.run("DELETE FROM list_pins WHERE list_id = ? AND user_id = ?", [id, auth.userId]); changed = true; }
  if (changed) await saveDb();
  return NextResponse.json({ list_id: id, active: add, changed });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, true); }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, false); }
// 現在の状態取得
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return aiError("IDが不正です", 400);
  const db = await getDb();
  const list = one(db, "SELECT id, user_id, is_private FROM lists WHERE id = ?", [id]);
  if (!list || (Number(list.is_private ?? 0) === 1 && Number(list.user_id) !== auth.userId)) return aiError("リストが見つかりません", 404);
  if (Number(list.user_id) !== auth.userId && !(await canViewUserContent(auth.userId, Number(list.user_id)))) return aiError("リストが見つかりません", 404);
  const row = one(db, "SELECT 1 AS x FROM list_pins WHERE user_id = ? AND list_id = ?", [auth.userId, id]);
  return NextResponse.json({ list_id: id, pinned: !!row, active: !!row });
}
