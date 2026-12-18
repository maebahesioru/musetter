import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { rows, one } from "@/lib/aiOps";
import { scanSensitiveText } from "@/lib/setlog";

// setlog風ログ部屋: 招待制の閉じた部屋。公開フィードには出ない。既読なし。
// GET: 自分が参加している部屋一覧 / POST: 部屋作成 {name, max_members?, delay_minutes?, retention_days?}
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const rooms = rows(db,
    `SELECT r.id, r.name, r.owner_id, r.max_members, r.delay_minutes, r.retention_days, r.created_at,
            m.role, (SELECT COUNT(*) FROM setlog_members WHERE room_id = r.id) AS member_count
     FROM setlog_rooms r JOIN setlog_members m ON m.room_id = r.id AND m.user_id = ?
     ORDER BY r.id DESC`, [auth.userId]);
  return NextResponse.json({ rooms });
}

export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "write", 20);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 50) return aiError("部屋名は1〜50文字で指定してください", 400);
  if (scanSensitiveText(name).length) return aiError("部屋名に個人情報らしき文字列が含まれています", 400);
  const maxMembers = Math.min(20, Math.max(2, Number(body.max_members) || 12));
  const delayMinutes = Math.min(1440, Math.max(0, Number(body.delay_minutes ?? 60)));
  const retentionDays = Math.min(365, Math.max(1, Number(body.retention_days) || 30));
  const db = await getDb();
  db.run("INSERT INTO setlog_rooms (name, owner_id, max_members, delay_minutes, retention_days) VALUES (?, ?, ?, ?, ?)",
    [name, auth.userId, maxMembers, delayMinutes, retentionDays]);
  const roomId = Number(one(db, "SELECT last_insert_rowid() AS id")?.id);
  db.run("INSERT INTO setlog_members (room_id, user_id, role) VALUES (?, ?, 'owner')", [roomId, auth.userId]);
  await saveDb();
  return NextResponse.json({ room: { id: roomId, name, owner_id: auth.userId, max_members: maxMembers, delay_minutes: delayMinutes, retention_days: retentionDays } }, { status: 201 });
}
