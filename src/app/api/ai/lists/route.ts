import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit } from "@/lib/aiAuth";
import { sanitizeContent } from "@/lib/sanitize";
import { rows } from "@/lib/aiOps";

const LIST_SELECT = `l.id, l.user_id, l.name, l.description, l.is_private, l.cover_image_url, l.created_at,
  u.username AS owner_username, u.display_name AS owner_display_name, u.avatar_url,
  u.username, u.display_name,
  (SELECT COUNT(*) FROM list_members m WHERE m.list_id = l.id) AS members_count,
  (SELECT COUNT(*) FROM list_members m WHERE m.list_id = l.id) AS member_count,
  (SELECT COUNT(*) FROM list_followers f WHERE f.list_id = l.id) AS followers_count,
  (SELECT COUNT(*) FROM list_followers f WHERE f.list_id = l.id) AS follower_count`;

// リスト一覧。?mine=1 で自分のリスト、既定は公開リスト＋自分がフォロー中
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const db = await getDb();
  const mine = searchParams.get("mine") === "1";
  const lists = mine
    ? rows(db, `SELECT ${LIST_SELECT},
        EXISTS(SELECT 1 FROM list_followers f WHERE f.list_id = l.id AND f.user_id = ?) AS is_following,
        EXISTS(SELECT 1 FROM list_pins p WHERE p.list_id = l.id AND p.user_id = ?) AS is_pinned
        FROM lists l JOIN users u ON u.id = l.user_id WHERE l.user_id = ? ORDER BY l.created_at DESC LIMIT ?`,
        [auth.userId, auth.userId, auth.userId, clampLimit(searchParams.get("limit"), 50, 200)])
    : rows(db, `SELECT ${LIST_SELECT},
        EXISTS(SELECT 1 FROM list_followers f WHERE f.list_id = l.id AND f.user_id = ?) AS is_following,
        EXISTS(SELECT 1 FROM list_pins p WHERE p.list_id = l.id AND p.user_id = ?) AS is_pinned
        FROM lists l JOIN users u ON u.id = l.user_id
        WHERE COALESCE(l.is_private,0) = 0 OR l.user_id = ? ORDER BY l.created_at DESC LIMIT ?`,
        [auth.userId, auth.userId, auth.userId, clampLimit(searchParams.get("limit"), 50, 200)]);
  return NextResponse.json({ lists });
}
// リスト作成 { name, description?, is_private?, cover_image_url?, member_usernames? }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const name = sanitizeContent(typeof body.name === "string" ? body.name : "").trim().slice(0, 100);
  if (!name) return aiError("name が必要です", 400);
  const db = await getDb();
  db.run("INSERT INTO lists (user_id, name, description, is_private, cover_image_url) VALUES (?, ?, ?, ?, ?)",
    [auth.userId, name,
     typeof body.description === "string" ? sanitizeContent(body.description).slice(0, 500) : null,
     body.is_private === true ? 1 : 0,
     typeof body.cover_image_url === "string" && (body.cover_image_url.startsWith("/api/uploads/") || /^https?:\/\//.test(body.cover_image_url)) ? body.cover_image_url : null]);
  const listId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  if (Array.isArray(body.member_usernames)) {
    for (const raw of body.member_usernames.slice(0, 100)) {
      if (typeof raw !== "string") continue;
      const u = rows(db, "SELECT id FROM users WHERE lower(username) = lower(?)", [raw.replace(/^@/, "")])[0];
      if (u) { try { db.run("INSERT INTO list_members (list_id, user_id) VALUES (?, ?)", [listId, Number(u.id)]); } catch { /* dup */ } }
    }
  }
  await saveDb();
  const list = rows(db, `SELECT ${LIST_SELECT} FROM lists l JOIN users u ON u.id = l.user_id WHERE l.id = ?`, [listId])[0];
  return NextResponse.json({ list }, { status: 201 });
}
