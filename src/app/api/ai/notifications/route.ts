import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, clampLimit, clampOffset } from "@/lib/aiAuth";
import { invalidateUnreadCache, getUnreadCount } from "@/lib/models/notification";
import { getPostVisibilityForViewer, canViewUserContent } from "@/lib/privacy";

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
  try { db.run("ALTER TABLE notifications ADD COLUMN data TEXT"); } catch { /* 既存 */ }
  const r = db.exec(
    `SELECT n.id, n.type, n.post_id, n.comment_id, n.is_read, n.created_at, n.data,
            u.id AS actor_id, u.username AS actor_username, u.display_name AS actor_display_name, u.avatar_url AS actor_avatar_url,
            p.content AS post_content, c.content AS comment_content, c.user_id AS comment_user_id
     FROM notifications n JOIN users u ON u.id = n.actor_id
     LEFT JOIN posts p ON p.id = n.post_id
     LEFT JOIN comments c ON c.id = n.comment_id
     WHERE n.user_id = ? ${unreadOnly ? "AND n.is_read = 0" : ""} ${types.length ? `AND n.type IN (${types.map(() => "?").join(",")})` : ""}
       AND NOT EXISTS (
         SELECT 1 FROM user_blocks b
         WHERE (b.user_id = n.user_id AND b.blocked_user_id = n.actor_id)
            OR (b.user_id = n.actor_id AND b.blocked_user_id = n.user_id)
       )
     ORDER BY n.created_at DESC, n.id DESC LIMIT ? OFFSET ?`,
    [auth.userId, ...types, limit, offset]
  );
  const notifications = r.length ? r[0].values.map((row) => {
    const obj: Record<string, unknown> = {};
    r[0].columns.forEach((col, i) => { obj[col] = row[i]; });
    // data はJSON文字列で保存されているのでオブジェクトに戻す
    if (typeof obj.data === "string") {
      try { obj.data = JSON.parse(obj.data); } catch { obj.data = null; }
    }
    return obj;
  }) : [];
  // 通知作成後に投稿/コメントが非公開化された場合でも本文を残さない（UI版と同等）
  {
    const postVisibility = new Map<number, boolean>();
    for (const notification of notifications) {
      const postId = notification.post_id;
      if (postId !== null && postId !== undefined) {
        const pid = Number(postId);
        if (Number.isInteger(pid) && pid > 0) {
          if (!postVisibility.has(pid)) {
            postVisibility.set(pid, (await getPostVisibilityForViewer(auth.userId, pid)).visible);
          }
          if (!postVisibility.get(pid)) {
            notification.post_content = null;
            notification.comment_content = null;
          }
        }
      }
      const commentUserId = notification.comment_user_id;
      if (commentUserId !== null && commentUserId !== undefined) {
        const cuid = Number(commentUserId);
        if (Number.isInteger(cuid) && cuid > 0 && !(await canViewUserContent(auth.userId, cuid))) {
          notification.comment_content = null;
        }
      }
      delete notification.comment_user_id;
    }
  }
  const unreadCount = await getUnreadCount(auth.userId);
  const grouped = searchParams.get("grouped") === "1" || searchParams.get("grouped") === "true"
    ? Object.values(notifications.reduce<Record<string, Record<string, unknown>>>((acc, n) => {
        const key = `${n.type}:${n.post_id ?? ""}:${n.comment_id ?? ""}`;
        if (!acc[key]) acc[key] = { ...n, count: 0, actors: [] as unknown[] };
        acc[key].count = Number(acc[key].count) + 1;
        (acc[key].actors as unknown[]).push({ id: n.actor_id, username: n.actor_username });
        return acc;
      }, {}))
    : undefined;
  return NextResponse.json({ notifications, ...(grouped ? { grouped } : {}), unread_count: unreadCount, limit, offset });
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
  return NextResponse.json({ unread_count: await getUnreadCount(auth.userId) });
}
