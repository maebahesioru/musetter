import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser } from "@/lib/aiSerialize";
import { rows, POST_SELECT } from "@/lib/aiOps";

// 自分のデータ一式（投稿・返信・いいね・フォロー・リスト・下書き・ブックマーク等）
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "export", 10);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const me = db.exec(`SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = ?`, [auth.userId]);
  return NextResponse.json({
    user: me.length ? publicUser(me[0].values[0], me[0].columns) : null,
    posts: rows(db, `SELECT ${POST_SELECT} FROM posts p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? ORDER BY p.created_at DESC LIMIT 1000`, [auth.userId]),
    replies: rows(db, "SELECT * FROM comments WHERE user_id = ? ORDER BY created_at DESC LIMIT 1000", [auth.userId]),
    liked_post_ids: rows(db, "SELECT post_id, created_at FROM likes WHERE user_id = ? ORDER BY created_at DESC LIMIT 1000", [auth.userId]),
    following: rows(db, "SELECT u.id, u.username, u.display_name FROM follows f JOIN users u ON u.id = f.following_id WHERE f.follower_id = ?", [auth.userId]),
    followers: rows(db, "SELECT u.id, u.username, u.display_name FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.following_id = ?", [auth.userId]),
    lists: rows(db, "SELECT * FROM lists WHERE user_id = ?", [auth.userId]),
    drafts: rows(db, "SELECT * FROM drafts WHERE user_id = ?", [auth.userId]),
    bookmarks: rows(db, "SELECT post_id, folder_id, created_at FROM bookmarks WHERE user_id = ?", [auth.userId]),
    hashtag_follows: rows(db, "SELECT hashtag, created_at FROM hashtag_follows WHERE user_id = ?", [auth.userId]),
    messages_sent: rows(db, "SELECT id, conversation_id, content, image_url, created_at FROM messages WHERE sender_id = ? ORDER BY created_at DESC LIMIT 1000", [auth.userId]),
    wallet_transactions: (() => { try { return rows(db, "SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1000", [auth.userId]); } catch { return []; } })(),
    subscriptions: (() => { try { return rows(db, "SELECT * FROM subscriptions WHERE user_id = ?", [auth.userId]); } catch { return []; } })(),
    notifications: rows(db, "SELECT id, type, actor_id, post_id, comment_id, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 1000", [auth.userId]),
    bookmark_folders: (() => { try { return rows(db, "SELECT * FROM bookmark_folders WHERE user_id = ?", [auth.userId]); } catch { return []; } })(),
    search_history: rows(db, "SELECT id, query, created_at FROM search_history WHERE user_id = ?", [auth.userId]),
    reports: (() => { try { return rows(db, "SELECT * FROM reports WHERE reporter_id = ?", [auth.userId]); } catch { return []; } })(),
    gifts_sent: (() => { try { return rows(db, "SELECT * FROM shop_gifts WHERE sender_id = ?", [auth.userId]); } catch { return []; } })(),
    gifts_received: (() => { try { return rows(db, "SELECT * FROM shop_gifts WHERE receiver_id = ?", [auth.userId]); } catch { return []; } })(),
  });
}
