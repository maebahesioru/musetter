import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { one, parseId } from "@/lib/aiOps";
import { hashOpaqueToken } from "@/lib/tokenHash";
import { isoUtc } from "@/lib/setlog";

// 招待コード発行: 期限付き（既定24時間・最大7日）・1回限り・ハッシュのみ保存。
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 20);
  if (!isAiAuth(auth)) return auth;
  const roomId = parseId((await params).id);
  if (!roomId) return aiError("部屋IDが不正です", 400);
  const db = await getDb();
  const room = one(db, "SELECT * FROM setlog_rooms WHERE id = ?", [roomId]);
  if (!room) return aiError("部屋が見つかりません", 404);
  const member = one(db, "SELECT role FROM setlog_members WHERE room_id = ? AND user_id = ?", [roomId, auth.userId]);
  if (!member) return aiError("この部屋のメンバーではありません", 403);
  const body = await readJson(request);
  const hours = Math.min(168, Math.max(1, Number(body.expires_hours) || 24));
  const code = "setlog_invite_" + randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + hours * 3600 * 1000);
  db.run("INSERT INTO setlog_invites (room_id, code_hash, created_by, expires_at) VALUES (?, ?, ?, ?)",
    [roomId, hashOpaqueToken(code), auth.userId, isoUtc(expiresAt)]);
  await saveDb();
  return NextResponse.json({ invite_code: code, room_id: roomId, expires_at: isoUtc(expiresAt), note: "1回限り・期限付き。公開投稿に貼らないでください" }, { status: 201 });
}
