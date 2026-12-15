import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, resolveUserId, clampLimit, clampOffset } from "@/lib/aiAuth";
import { createNotification } from "@/lib/models/notification";
import { rows, one } from "@/lib/aiOps";
import { isBlockedBetween } from "@/lib/privacy";

// 自分宛のフォローリクエスト一覧（＋自分が送った分）
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  db.run("CREATE TABLE IF NOT EXISTS follow_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, requester_id INTEGER NOT NULL, target_id INTEGER NOT NULL, status TEXT DEFAULT 'pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(requester_id, target_id))");
  const { searchParams } = new URL(request.url);
  const limit = clampLimit(searchParams.get("limit"), 500, 500);
  const incoming = rows(db, `SELECT fr.id, fr.requester_id, fr.status, fr.created_at, u.username, u.display_name, u.avatar_url
    FROM follow_requests fr JOIN users u ON u.id = fr.requester_id
    WHERE fr.target_id = ? AND fr.status = 'pending' ORDER BY fr.created_at DESC, fr.id DESC LIMIT ? OFFSET ?`,
    [auth.userId, clampLimit(searchParams.get("incoming_limit"), limit, 500), clampOffset(searchParams.get("incoming_offset") ?? searchParams.get("offset"))]);
  const outgoing = rows(db, `SELECT fr.id, fr.target_id, fr.status, fr.created_at, u.username, u.display_name, u.avatar_url
    FROM follow_requests fr JOIN users u ON u.id = fr.target_id
    WHERE fr.requester_id = ? AND fr.status = 'pending' ORDER BY fr.created_at DESC, fr.id DESC LIMIT ? OFFSET ?`,
    [auth.userId, clampLimit(searchParams.get("outgoing_limit"), limit, 500), clampOffset(searchParams.get("outgoing_offset") ?? searchParams.get("offset"))]);
  return NextResponse.json({ incoming, outgoing });
}
// 承認/拒否 { user: "@username"|id, action: "approve"|"reject" }、取消 { user, action: "cancel" }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const otherId = typeof body.user === "string" || typeof body.user === "number" ? await resolveUserId(String(body.user)) : null;
  if (!otherId) return aiError("user が見つかりません", 404);
  const action = typeof body.action === "string" ? body.action : "";
  const db = await getDb();
  if (action === "cancel") {
    const removed = db.exec("DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ? AND status = 'pending' RETURNING id", [auth.userId, otherId]);
    if (!removed.length || !removed[0].values.length) return aiError("リクエストがありません", 404);
    await saveDb();
    return NextResponse.json({ cancelled: true });
  }
  if (action !== "approve" && action !== "reject") return aiError("action は approve|reject|cancel です", 400);
  const req = one(db, "SELECT id FROM follow_requests WHERE requester_id = ? AND target_id = ? AND status = 'pending'", [otherId, auth.userId]);
  if (!req) return aiError("リクエストがありません", 404);
  // 承認時にブロック関係を再確認する（リクエスト後にブロックされた場合の迂回防止）
  if (action === "approve" && (await isBlockedBetween(auth.userId, otherId))) {
    db.run("DELETE FROM follow_requests WHERE id = ?", [Number(req.id)]);
    await saveDb();
    return aiError("ブロック関係のため承認できません", 403);
  }
  db.run("DELETE FROM follow_requests WHERE id = ?", [Number(req.id)]);
  if (action === "approve") {
    try { db.run("INSERT INTO follows (follower_id, following_id) VALUES (?, ?)", [otherId, auth.userId]); } catch { /* already */ }
    await saveDb();
    await createNotification(otherId, auth.userId, "follow");
    return NextResponse.json({ approved: true });
  }
  await saveDb();
  return NextResponse.json({ rejected: true });
}
