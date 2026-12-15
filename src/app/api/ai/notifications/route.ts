import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, clampLimit, clampOffset } from "@/lib/aiAuth";
import { invalidateUnreadCache } from "@/lib/models/notification";

// 通知確認。?unread_only=1&limit=&offset=&type=like|retweet|comment|follow|mention|quote 等（カンマ区切り可）
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const limit = clampLimit(searchParams.get("limit"), 30, 100);
  const offset = clampOffset(searchParams.get("offset"));
  const unreadOnly = searchParams.get("unread_only") === "1" || searchParams.get("unread_only") === "true";
  const types = (searchParams.get("type") || "").split(",").map((t) => t.trim()).filter((t) => /^[a-z_]+$/.test(t)).slice(0, 10);
  const db = await getDb();
  const r = db.exec(
    `SELECT n.id, n.type, n.post_id, n.comment_id, n.is_read, n.created_at,
            u.id AS actor_id, u.username AS actor_username, u.display_name AS actor_display_name, u.avatar_url AS actor_avatar_url,
            p.content AS post_content, c.content AS comment_content
     FROM notifications n JOIN users u ON u.id = n.actor_id
     LEFT JOIN posts p ON p.id = n.post_id
     LEFT JOIN comments c ON c.id = n.comment_id
     WHERE n.user_id = ? ${unreadOnly ? "AND n.is_read = 0" : ""} ${types.length ? `AND n.type IN (${types.map(() => "?").join(",")})` : ""}
     ORDER BY n.created_at DESC, n.id DESC LIMIT ? OFFSET ?`,
    [auth.userId, ...types, limit, offset]
  );
  const notifications = r.length ? r[0].values.map((row) => {
    const obj: Record<string, unknown> = {};
    r[0].columns.forEach((col, i) => { obj[col] = row[i]; });
    return obj;
  }) : [];
  const unread = db.exec("SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0", [auth.userId]);
  const grouped = searchParams.get("grouped") === "1" || searchParams.get("grouped") === "true"
    ? Object.values(notifications.reduce<Record<string, Record<string, unknown>>>((acc, n) => {
        const key = `${n.type}:${n.post_id ?? ""}:${n.comment_id ?? ""}`;
        if (!acc[key]) acc[key] = { ...n, count: 0, actors: [] as unknown[] };
        acc[key].count = Number(acc[key].count) + 1;
        (acc[key].actors as unknown[]).push({ id: n.actor_id, username: n.actor_username });
        return acc;
      }, {}))
    : undefined;
  return NextResponse.json({ notifications, ...(grouped ? { grouped } : {}), unread_count: Number(unread[0].values[0][0]), limit, offset });
}

// 既読化 { all: true } または { ids: [1,2] }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "write", 60);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const db = await getDb();
  if (body.all === true) {
    db.run("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0", [auth.userId]);
  } else if (Array.isArray(body.ids)) {
    const ids = body.ids.filter((v): v is number => typeof v === "number" && v > 0).slice(0, 200);
    if (ids.length) {
      db.run(`UPDATE notifications SET is_read = 1 WHERE user_id = ? AND id IN (${ids.map(() => "?").join(",")})`, [auth.userId, ...ids]);
    }
  }
  await saveDb();
  invalidateUnreadCache(auth.userId);
  const unread = db.exec("SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0", [auth.userId]);
  return NextResponse.json({ unread_count: Number(unread[0].values[0][0]) });
}
