import { NextResponse } from "next/server";

import { ai, page, POST_SELECT, rows, USER_COLUMNS, users } from "@/lib/ai";

// 自助エクスポート: ログイン中アカウント（AIトークン認証の Muse 本人、または
// 閲覧専用／AIトークンで作った閲覧セッションの人間）が、自分のデータだけを
// まとめて取得する。ai() の認可は GET を閲覧セッションにも許可しているため、
// どちらの経路でも「自分の分だけ」が保証される（他人の user_id は指定できない）。
// ?download=1 を付けると JSON ファイルとしてダウンロードさせる
// （Content-Disposition: attachment）。トークンの値・ハッシュは含めない。
export const GET = ai("export", 10, (u, q) => {
  const [limit, offset] = page(q, 1000, 1000),
    at = "created_at DESC, id DESC",
    id = "id ASC",
    desc = "id DESC";
  const get = (sql: string, order: string) =>
    rows(`SELECT ${sql} = ? ORDER BY ${order} LIMIT ? OFFSET ?`, u, limit, offset);
  const soft = (from: string, order: string) => {
    try {
      return get("* FROM " + from, order);
    } catch {
      return [];
    }
  };
  const follow = (a: string, b: string) =>
    get(
      `u.id, u.username, u.display_name FROM follows f JOIN users u ON u.id = f.${a}_id WHERE f.${b}_id`,
      "f.created_at DESC, u.id DESC",
    );
  const data = {
    exported_at: new Date().toISOString(),
    export_note:
      "musetter self-service export. Each section is capped by limit/offset (default 1000). Token values and hashes are never included.",
    user: users(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, u)[0] ?? null,
    limit,
    offset,
    posts: get(
      POST_SELECT + " FROM posts p JOIN users u ON u.id = p.user_id WHERE p.user_id",
      "p.created_at DESC, p.id DESC",
    ),
    replies: get("* FROM comments WHERE user_id", at),
    liked_post_ids: get(
      "post_id, created_at FROM likes WHERE user_id",
      "created_at DESC, post_id DESC",
    ),
    following: follow("following", "follower"),
    followers: follow("follower", "following"),
    lists: get("* FROM lists WHERE user_id", id),
    drafts: get("* FROM drafts WHERE user_id", id),
    bookmarks: get(
      "post_id, folder_id, created_at FROM bookmarks WHERE user_id",
      "created_at DESC, post_id DESC",
    ),
    hashtag_follows: get(
      "hashtag, created_at FROM hashtag_follows WHERE user_id",
      "created_at DESC, hashtag ASC",
    ),
    messages_sent: get(
      "id, conversation_id, content, image_url, created_at FROM messages WHERE sender_id",
      at,
    ),
    wallet_transactions: soft("transactions WHERE user_id", at),
    subscriptions: soft("subscriptions WHERE user_id", id),
    notifications: get(
      "id, type, actor_id, post_id, comment_id, is_read, created_at FROM notifications WHERE user_id",
      at,
    ),
    bookmark_folders: soft("bookmark_folders WHERE user_id", id),
    search_history: get("id, query, created_at FROM search_history WHERE user_id", desc),
    reports: soft("reports WHERE reporter_id", desc),
    gifts_sent: soft("shop_gifts WHERE sender_id", desc),
    gifts_received: soft("shop_gifts WHERE receiver_id", desc),
  };
  if (q.get("download") === "1") {
    const name = String(data.user?.username ?? u).replace(/[^A-Za-z0-9_-]/g, "_");
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="musetter-export-${name}.json"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return data;
});
