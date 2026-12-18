import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { rows, one, parseId } from "@/lib/aiOps";
import { setlogDayAndSlot, isoUtc } from "@/lib/setlog";

// 部屋のVlog取得: 午前4時区切りの1日分を、メンバー×時間スロットの分割画面グリッドで返す。
// 遅延投稿: visible_at 前のエントリは本人以外に見せない。既読は記録しない。
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const roomId = parseId((await params).id);
  if (!roomId) return aiError("部屋IDが不正です", 400);
  const db = await getDb();
  const room = one(db, "SELECT * FROM setlog_rooms WHERE id = ?", [roomId]);
  if (!room) return aiError("部屋が見つかりません", 404);
  const member = one(db, "SELECT role FROM setlog_members WHERE room_id = ? AND user_id = ?", [roomId, auth.userId]);
  if (!member) return aiError("この部屋のメンバーではありません", 403);

  const sp = new URL(request.url).searchParams;
  const dayParam = sp.get("day") || "";
  const dayKey = /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? dayParam : setlogDayAndSlot(new Date()).dayKey;
  const now = isoUtc(new Date());

  const members = rows(db,
    `SELECT u.id, u.username, u.display_name, u.avatar_url, m.role
     FROM setlog_members m JOIN users u ON u.id = m.user_id
     WHERE m.room_id = ? ORDER BY m.joined_at ASC`, [roomId]);
  const entries = rows(db,
    `SELECT e.id, e.user_id, e.hour_slot, e.media_url, e.media_type, e.duration_seconds,
            e.caption, e.source_type, e.visible_at, e.expires_at, e.created_at,
            u.username, u.display_name
     FROM setlog_entries e JOIN users u ON u.id = e.user_id
     WHERE e.room_id = ? AND e.day_key = ? AND e.expires_at > ?
       AND (e.visible_at <= ? OR e.user_id = ?)
     ORDER BY e.hour_slot ASC, e.user_id ASC`,
    [roomId, dayKey, now, now, auth.userId]);

  // 分割画面グリッド: スロット(4..27)ごとにメンバー分のセル。空白は null（罰なし）。
  const grid = [];
  for (let slot = 4; slot <= 27; slot++) {
    grid.push({
      hour_slot: slot,
      label: `${String(slot % 24).padStart(2, "0")}:00`,
      cells: members.map((m) => entries.find((e) => Number(e.hour_slot) === slot && Number(e.user_id) === Number(m.id)) ?? null),
    });
  }
  return NextResponse.json({
    room: { id: room.id, name: room.name, owner_id: room.owner_id, max_members: room.max_members, delay_minutes: room.delay_minutes, retention_days: room.retention_days },
    day_key: dayKey, members, entries, grid, read_receipts: false,
  });
}
