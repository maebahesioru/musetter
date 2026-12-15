import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { sanitizeContent } from "@/lib/sanitize";
import { rows } from "@/lib/aiOps";
import { listLimit } from "@/lib/models/shop";
import { parseAiUploadUrl } from "@/lib/aiPostInput";
import { parseBoolQuery } from "@/lib/queryParams";

const LIST_SELECT = `l.id, l.user_id, l.name, l.description, l.is_private, l.cover_image_url, l.created_at,
  u.username AS owner_username, u.display_name AS owner_display_name, u.avatar_url,
  u.username, u.display_name,
  (SELECT COUNT(*) FROM list_members m WHERE m.list_id = l.id) AS members_count,
  (SELECT COUNT(*) FROM list_members m WHERE m.list_id = l.id) AS member_count,
  (SELECT COUNT(*) FROM list_followers f WHERE f.list_id = l.id) AS followers_count,
  (SELECT COUNT(*) FROM list_followers f WHERE f.list_id = l.id) AS follower_count`;

// リスト一覧。?mine=1 で自分のリスト、?type=discover で公開リストをフォロワー数降順（自分除外、UI discover 相当）、
 // 既定は公開リスト＋自分のリスト
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const db = await getDb();
  const limit = clampLimit(searchParams.get("limit"), 50, 200);
  const offset = clampOffset(searchParams.get("offset"));
  const mine = parseBoolQuery(searchParams.get("mine"));
  const lists = searchParams.get("type") === "discover"
    ? rows(db, `SELECT ${LIST_SELECT},
        EXISTS(SELECT 1 FROM list_followers f WHERE f.list_id = l.id AND f.user_id = ?) AS is_following,
        EXISTS(SELECT 1 FROM list_pins p WHERE p.list_id = l.id AND p.user_id = ?) AS is_pinned
        FROM lists l JOIN users u ON u.id = l.user_id
        WHERE COALESCE(l.is_private,0) = 0 AND l.user_id != ?
          AND COALESCE(u.is_suspended,0) = 0
          AND (COALESCE(u.is_private,0) = 0 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
          AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ? AND b.blocked_user_id = u.id) OR (b.user_id = u.id AND b.blocked_user_id = ?))
        ORDER BY follower_count DESC, l.created_at DESC, l.id DESC LIMIT ? OFFSET ?`,
        [auth.userId, auth.userId, auth.userId, auth.userId, auth.userId, auth.userId, limit, offset])
    : mine
    ? rows(db, `SELECT ${LIST_SELECT},
        EXISTS(SELECT 1 FROM list_followers f WHERE f.list_id = l.id AND f.user_id = ?) AS is_following,
        EXISTS(SELECT 1 FROM list_pins p WHERE p.list_id = l.id AND p.user_id = ?) AS is_pinned
        FROM lists l JOIN users u ON u.id = l.user_id WHERE l.user_id = ? ORDER BY l.created_at DESC, l.id DESC LIMIT ? OFFSET ?`,
        [auth.userId, auth.userId, auth.userId, limit, offset])
    : rows(db, `SELECT ${LIST_SELECT},
        EXISTS(SELECT 1 FROM list_followers f WHERE f.list_id = l.id AND f.user_id = ?) AS is_following,
        EXISTS(SELECT 1 FROM list_pins p WHERE p.list_id = l.id AND p.user_id = ?) AS is_pinned
        FROM lists l JOIN users u ON u.id = l.user_id
        WHERE l.user_id = ? OR (COALESCE(l.is_private,0) = 0
          AND COALESCE(u.is_suspended,0) = 0
          AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ? AND b.blocked_user_id = u.id) OR (b.user_id = u.id AND b.blocked_user_id = ?))
          AND (COALESCE(u.is_private,0) = 0 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id)))
        ORDER BY l.created_at DESC, l.id DESC LIMIT ? OFFSET ?`,
        [auth.userId, auth.userId, auth.userId, auth.userId, auth.userId, auth.userId, limit, offset]);
  return NextResponse.json({ lists });
}
// リスト作成 { name, description?, is_private?, cover_image_url?, member_usernames? }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const name = sanitizeContent(typeof body.name === "string" ? body.name : "").trim();
  if (!name) return aiError("name が必要です", 400);
  if (name.length > 100) return aiError("name は100文字以内です", 400);
  if (body.description !== undefined && body.description !== null && typeof body.description !== "string") return aiError("description が不正です", 400);
  if (typeof body.description === "string" && sanitizeContent(body.description).length > 500) return aiError("description は500文字以内です", 400);
  if (body.is_private !== undefined && body.is_private !== null && typeof body.is_private !== "boolean") return aiError("is_private は boolean で指定してください", 400);
  if (Array.isArray(body.member_usernames) && body.member_usernames.length > 100) return aiError("member_usernames は最大100件です", 400);
  const coverImageUrl = parseAiUploadUrl(body.cover_image_url);
  if (body.cover_image_url !== undefined && body.cover_image_url !== null && body.cover_image_url !== "" && !coverImageUrl) return aiError("cover_image_url が不正です（アップロード済みURLを2048文字以内で指定してください）", 400);
  const db = await getDb();
  const maxLists = listLimit(db, auth.userId);
  const listCount = Number(db.exec("SELECT COUNT(*) FROM lists WHERE user_id = ?", [auth.userId])[0]?.values[0]?.[0] ?? 0);
  if (listCount >= maxLists) return aiError(`リストは${maxLists}件まで作成できます`, 400);
  db.run("INSERT INTO lists (user_id, name, description, is_private, cover_image_url) VALUES (?, ?, ?, ?, ?)",
    [auth.userId, name,
     typeof body.description === "string" ? sanitizeContent(body.description) : null,
     body.is_private === true ? 1 : 0,
     coverImageUrl]);
  const listId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  if (Array.isArray(body.member_usernames)) {
    for (const raw of body.member_usernames) {
      if (typeof raw !== "string") continue;
      const u = rows(db, "SELECT id FROM users WHERE lower(username) = lower(?)", [raw.replace(/^@/, "")])[0];
      if (u) { try { db.run("INSERT INTO list_members (list_id, user_id) VALUES (?, ?)", [listId, Number(u.id)]); } catch { /* dup */ } }
    }
  }
  await saveDb();
  const list = rows(db, `SELECT ${LIST_SELECT} FROM lists l JOIN users u ON u.id = l.user_id WHERE l.id = ?`, [listId])[0];
  return NextResponse.json({ list }, { status: 201 });
}
