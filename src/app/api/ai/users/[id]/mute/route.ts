import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, resolveUserId } from "@/lib/aiAuth";
import { one } from "@/lib/aiOps";

async function handle(request: NextRequest, params: Promise<{ id: string }>, add: boolean) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const targetId = await resolveUserId((await params).id);
  if (!targetId) return aiError("ユーザーが見つかりません", 404);
  if (targetId === auth.userId) return aiError("自分自身は対象にできません", 400);
  const db = await getDb();
  const existing = one(db, "SELECT 1 AS x FROM user_mutes WHERE user_id = ? AND muted_user_id = ?", [auth.userId, targetId]);
  let changed = false;
  if (add && !existing) {
    db.run("INSERT INTO user_mutes (user_id, muted_user_id) VALUES (?, ?)", [auth.userId, targetId]);

    changed = true;
  } else if (!add && existing) {
    db.run("DELETE FROM user_mutes WHERE user_id = ? AND muted_user_id = ?", [auth.userId, targetId]);
    changed = true;
  }
  if (changed) await saveDb();
  return NextResponse.json({ user_id: targetId, active: add, changed });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, true); }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, false); }
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const targetId = await resolveUserId((await params).id);
  if (!targetId) return aiError("ユーザーが見つかりません", 404);
  const db = await getDb();
  const row = one(db, "SELECT 1 AS x FROM user_mutes WHERE user_id = ? AND muted_user_id = ?", [auth.userId, targetId]);
  return NextResponse.json({ user_id: targetId, muted: !!row, active: !!row });
}
