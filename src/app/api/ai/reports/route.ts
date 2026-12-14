import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, resolveUserId } from "@/lib/aiAuth";
import { sanitizeContent } from "@/lib/sanitize";
import { rows } from "@/lib/aiOps";

// 通報 { post_id?, user?, reason, description? }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "report", 10);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const reason = sanitizeContent(typeof body.reason === "string" ? body.reason : "").trim().slice(0, 200);
  if (!reason) return aiError("reason が必要です", 400);
  const postId = typeof body.post_id === "number" ? body.post_id : null;
  const userId = typeof body.user === "string" || typeof body.user === "number" ? await resolveUserId(String(body.user)) : null;
  if (!postId && !userId) return aiError("post_id か user のどちらかが必要です", 400);
  const db = await getDb();
  db.run("INSERT INTO reports (reporter_id, reported_user_id, reported_post_id, reason, description) VALUES (?, ?, ?, ?, ?)",
    [auth.userId, userId, postId, reason, typeof body.description === "string" ? sanitizeContent(body.description).slice(0, 1000) : null]);
  const id = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  await saveDb();
  return NextResponse.json({ report: { id, status: "pending" } }, { status: 201 });
}
// 自分の通報一覧
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const reports = rows(db, "SELECT id, reported_user_id, reported_post_id, reason, status, created_at FROM reports WHERE reporter_id = ? ORDER BY created_at DESC LIMIT 100", [auth.userId]);
  return NextResponse.json({ reports });
}
