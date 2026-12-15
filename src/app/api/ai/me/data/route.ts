import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser } from "@/lib/aiSerialize";
import { rows, POST_SELECT } from "@/lib/aiOps";

// 自分のデータ一式（投稿・返信・いいね・フォロー・リスト・下書き・ブックマーク等）
// 全セクション共通の limit（既定・最大1000）/ offset でページングできる。
// 1000件を超えるセクションは offset を進めて繰り返し取得する（全セクションに
// 決定的な ORDER BY を付け、ページ間で重複・欠落しないようにしている）。
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "export", 10);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const sp = new URL(request.url).searchParams;
  const limit = clampLimit(sp.get("limit"), 1000, 1000);
  const offset = clampOffset(sp.get("offset"));
  const page = [auth.userId, limit, offset];
  const me = db.exec(`SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = ?`, [auth.userId]);
  return NextResponse.json({
    user: me.length ? publicUser(me[0].values[0], me[0].columns) : null,
    limit,
    offset,
    posts: rows(db, `SELECT ${POST_SELECT} FROM posts p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`, page),
    replies: rows(db, "SELECT * FROM comments WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?", page),
    liked_post_ids: rows(db, "SELECT post_id, created_at FROM likes WHERE user_id = ? ORDER BY created_at DESC, post_id DESC LIMIT ? OFFSET ?", page),
    following: rows(db, "SELECT u.id, u.username, u.display_name FROM follows f JOIN users u ON u.id = f.following_id WHERE f.follower_id = ? ORDER BY f.created_at DESC, u.id DESC LIMIT ? OFFSET ?", page),
    followers: rows(db, "SELECT u.id, u.username, u.display_name FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.following_id = ? ORDER BY f.created_at DESC, u.id DESC LIMIT ? OFFSET ?", page),
    lists: rows(db, "SELECT * FROM lists WHERE user_id = ? ORDER BY id ASC LIMIT ? OFFSET ?", page),
    drafts: rows(db, "SELECT * FROM drafts WHERE user_id = ? ORDER BY id ASC LIMIT ? OFFSET ?", page),
    bookmarks: rows(db, "SELECT post_id, folder_id, created_at FROM bookmarks WHERE user_id = ? ORDER BY created_at DESC, post_id DESC LIMIT ? OFFSET ?", page),
    hashtag_follows: rows(db, "SELECT hashtag, created_at FROM hashtag_follows WHERE user_id = ? ORDER BY created_at DESC, hashtag ASC LIMIT ? OFFSET ?", page),
    messages_sent: rows(db, "SELECT id, conversation_id, content, image_url, created_at FROM messages WHERE sender_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?", page),
    wallet_transactions: (() => { try { return rows(db, "SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?", page); } catch { return []; } })(),
    subscriptions: (() => { try { return rows(db, "SELECT * FROM subscriptions WHERE user_id = ? ORDER BY id ASC LIMIT ? OFFSET ?", page); } catch { return []; } })(),
    notifications: rows(db, "SELECT id, type, actor_id, post_id, comment_id, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?", page),
    bookmark_folders: (() => { try { return rows(db, "SELECT * FROM bookmark_folders WHERE user_id = ? ORDER BY id ASC LIMIT ? OFFSET ?", page); } catch { return []; } })(),
    search_history: rows(db, "SELECT id, query, created_at FROM search_history WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?", page),
    reports: (() => { try { return rows(db, "SELECT * FROM reports WHERE reporter_id = ? ORDER BY id DESC LIMIT ? OFFSET ?", page); } catch { return []; } })(),
    gifts_sent: (() => { try { return rows(db, "SELECT * FROM shop_gifts WHERE sender_id = ? ORDER BY id DESC LIMIT ? OFFSET ?", page); } catch { return []; } })(),
    gifts_received: (() => { try { return rows(db, "SELECT * FROM shop_gifts WHERE receiver_id = ? ORDER BY id DESC LIMIT ? OFFSET ?", page); } catch { return []; } })(),
  });
}
