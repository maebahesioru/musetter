import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { one } from "@/lib/aiOps";
import { hashOpaqueToken } from "@/lib/tokenHash";
import { isoUtc } from "@/lib/setlog";

// 招待コードで部屋に参加（1回限り・期限内・定員内のみ）。
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "write", 20);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const code = typeof body.invite_code === "string" ? body.invite_code.trim() : "";
  if (!code) return aiError("invite_code が必要です", 400);
  const db = await getDb();
  const invite = one(db, "SELECT * FROM setlog_invites WHERE code_hash = ?", [hashOpaqueToken(code)]);
  if (!invite) return aiError("招待コードが無効です", 404);
  if (invite.used_at) return aiError("この招待コードは使用済みです", 409);
  if (String(invite.expires_at) <= isoUtc(new Date())) return aiError("この招待コードは期限切れです", 410);
  const room = one(db, "SELECT * FROM setlog_rooms WHERE id = ?", [Number(invite.room_id)]);
  if (!room) return aiError("部屋が見つかりません", 404);
  const already = one(db, "SELECT role FROM setlog_members WHERE room_id = ? AND user_id = ?", [Number(room.id), auth.userId]);
  if (already) return NextResponse.json({ room: { id: room.id, name: room.name }, already_member: true });
  const count = Number(one(db, "SELECT COUNT(*) AS c FROM setlog_members WHERE room_id = ?", [Number(room.id)])?.c ?? 0);
  if (count >= Number(room.max_members)) return aiError("部屋が定員に達しています", 409);
  db.run("INSERT INTO setlog_members (room_id, user_id, role) VALUES (?, ?, 'member')", [Number(room.id), auth.userId]);
  db.run("UPDATE setlog_invites SET used_at = ?, used_by = ? WHERE id = ?", [isoUtc(new Date()), auth.userId, Number(invite.id)]);
  await saveDb();
  return NextResponse.json({ room: { id: room.id, name: room.name, max_members: room.max_members, delay_minutes: room.delay_minutes } }, { status: 201 });
}
