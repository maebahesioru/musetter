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
  const existing = one(db, "SELECT 1 AS x FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?", [auth.userId, targetId]);
  let changed = false;
  if (add && !existing) {
    db.run("INSERT INTO user_blocks (user_id, blocked_user_id) VALUES (?, ?)", [auth.userId, targetId]);
    db.run("DELETE FROM follows WHERE (follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?)", [auth.userId, targetId, targetId, auth.userId]);
    // フォローリクエストも両方向で消す（UI版と同等。残すと承認でブロックを迂回できる）
    try { db.run("DELETE FROM follow_requests WHERE (requester_id = ? AND target_id = ?) OR (requester_id = ? AND target_id = ?)", [auth.userId, targetId, targetId, auth.userId]); } catch { /* 無し */ }
    changed = true;
  } else if (!add && existing) {
    db.run("DELETE FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?", [auth.userId, targetId]);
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
  const row = one(db, "SELECT 1 AS x FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?", [auth.userId, targetId]);
  return NextResponse.json({ user_id: targetId, blocked: !!row, active: !!row });
}
