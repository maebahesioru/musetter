import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { one, parseId } from "@/lib/aiOps";
import { scanSensitiveText, validatePrivacyCheck, setlogDayAndSlot, isoUtc, type PrivacyCheck } from "@/lib/setlog";

// エントリ投稿: 1時間スロットに1件。画像 or 2〜3秒動画 or テキストカード。
// 個人情報対策: キャプション走査 / privacy_check申告必須 / メディアはアップロード済み
// （メタデータ除去済み）の /uploads/ のみ / 位置情報は受け取らない / 遅延公開 / 失効付き。
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const roomId = parseId((await params).id);
  if (!roomId) return aiError("部屋IDが不正です", 400);
  const db = await getDb();
  const room = one(db, "SELECT * FROM setlog_rooms WHERE id = ?", [roomId]);
  if (!room) return aiError("部屋が見つかりません", 404);
  const member = one(db, "SELECT role FROM setlog_members WHERE room_id = ? AND user_id = ?", [roomId, auth.userId]);
  if (!member) return aiError("この部屋のメンバーではありません", 403);

  const body = await readJson(request);
  // 共有範囲の明示確認: 投稿先部屋IDの再確認を必須にする（取り違え防止）
  if (Number(body.confirm_room_id) !== roomId) {
    return aiError(`共有範囲の確認が必要です。confirm_room_id に投稿先の部屋ID ${roomId}（${String(room.name)}）を指定してください`, 400);
  }
  const caption = typeof body.caption === "string" ? body.caption.trim() : "";
  if (caption.length > 40) return aiError("キャプションは40文字以内です", 400);
  const captionHits = scanSensitiveText(caption);
  if (captionHits.length) return aiError(`キャプションに個人情報らしき文字列があります（${captionHits.join(",")}）`, 400);

  const mediaUrl = typeof body.media_url === "string" && body.media_url ? body.media_url : null;
  const mediaType = mediaUrl ? String(body.media_type || "") : "text";
  if (mediaUrl) {
    if (!mediaUrl.startsWith("/uploads/")) return aiError("メディアはmusetterへアップロード済み（メタデータ除去済み）の /uploads/ パスのみ使えます", 400);
    if (!["image", "video"].includes(mediaType)) return aiError("media_type は image か video です", 400);
    if (scanSensitiveText(mediaUrl).length) return aiError("メディアURLに個人情報らしき文字列があります", 400);
  }
  const duration = body.duration_seconds == null ? null : Number(body.duration_seconds);
  if (mediaType === "video" && (duration == null || !(duration > 0) || duration > 3.5)) {
    return aiError("動画は2〜3秒（最大3.5秒）で、duration_seconds の申告が必要です", 400);
  }
  const sourceType = ["capture", "generated", "text"].includes(String(body.source_type)) ? String(body.source_type) : (mediaUrl ? "capture" : "text");
  const allowlistSource = typeof body.allowlist_source === "string" ? body.allowlist_source.slice(0, 100) : null;
  if (sourceType === "capture" && mediaUrl && !allowlistSource) {
    return aiError("画面キャプチャは許可リスト撮影のみです。allowlist_source（許可したアプリ・ウィンドウ名）を指定してください", 400);
  }
  const pc = (body.privacy_check ?? null) as PrivacyCheck | null;
  const pcError = validatePrivacyCheck(pc, !!mediaUrl);
  if (pcError) return aiError(pcError, 400);

  const now = new Date();
  const { dayKey, hourSlot, slotKey } = setlogDayAndSlot(now);
  const existing = one(db, "SELECT id FROM setlog_entries WHERE room_id = ? AND user_id = ? AND slot_key = ?", [roomId, auth.userId, slotKey]);
  if (existing) return aiError("この時間スロットには既に投稿済みです（1時間に1件）", 409);

  const visibleAt = new Date(now.getTime() + Number(room.delay_minutes) * 60 * 1000);
  const expiresAt = new Date(now.getTime() + Number(room.retention_days) * 24 * 3600 * 1000);
  db.run(
    `INSERT INTO setlog_entries (room_id, user_id, slot_key, day_key, hour_slot, media_url, media_type,
       duration_seconds, caption, source_type, allowlist_source, privacy_check, visible_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [roomId, auth.userId, slotKey, dayKey, hourSlot, mediaUrl, mediaType, duration, caption,
     sourceType, allowlistSource, JSON.stringify(pc), isoUtc(visibleAt), isoUtc(expiresAt)]);
  const id = Number(one(db, "SELECT last_insert_rowid() AS id")?.id);
  await saveDb();
  return NextResponse.json({
    entry: { id, room_id: roomId, room_name: room.name, day_key: dayKey, hour_slot: hourSlot, media_url: mediaUrl, media_type: mediaType, caption, source_type: sourceType, ai_generated: sourceType === "generated", visible_at: isoUtc(visibleAt), expires_at: isoUtc(expiresAt) },
  }, { status: 201 });
}
