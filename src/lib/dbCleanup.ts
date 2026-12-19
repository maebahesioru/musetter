import fs from "node:fs";
import type { Database } from "sql.js";
import { isUploadReferenced, resolveUploadPaths } from "./uploadCleanup";
import { refundActiveBetsSync } from "./models/wallet/betRefund";

/**
 * 投稿に紐づく子データを一括削除する。
 *
 * sql.js では PRAGMA foreign_keys が既定で無効なので、スキーマに書かれた
 * ON DELETE CASCADE は実際には動かない。投稿を消したのに likes / dislikes /
 * notifications / post_views / コメントの各種カウンタ行が残り続けるため、
 * 削除側で明示的に消す。
 */
export function purgePostChildren(db: Database, postId: number): void {
  // コメントの子データ（先に消す）
  const commentIds: number[] = [];
  try {
    const rows = db.exec("SELECT id FROM comments WHERE post_id = ?", [postId]);
    if (rows.length > 0) {
      for (const v of rows[0].values) commentIds.push(Number(v[0]));
    }
  } catch { /* テーブル未作成などは無視 */ }

  for (const cid of commentIds) {
    for (const t of [
      "comment_likes",
      "comment_dislikes",
      "comment_retweets",
      "comment_bookmarks",
      "comment_replies",
    ]) {
      try { db.run(`DELETE FROM ${t} WHERE comment_id = ?`, [cid]); } catch { /* noop */ }
    }
  }

  for (const t of [
    "likes",
    "dislikes",
    "retweets",
    "bookmarks",
    "comments",
    "post_views",
    "post_edit_history",
  ]) {
    try { db.run(`DELETE FROM ${t} WHERE post_id = ?`, [postId]); } catch { /* noop */ }
  }

  // 通知（いいね・返信・メンション等すべて post_id で紐づく）
  try { db.run("DELETE FROM notifications WHERE post_id = ?", [postId]); } catch { /* noop */ }
  // ベット・チップ（sql.js は外部キーが無効なので ON DELETE CASCADE / SET NULL は動かない）。
  // 投稿を消すと精算対象（JOIN posts）から外れるため、active ベットは全額返金する。
  refundActiveBetsSync(db, "post_id = ?", [postId]);
  try { db.run("UPDATE tips SET post_id = NULL WHERE post_id = ?", [postId]); } catch { /* noop */ }

  // 投票
  try {
    const poll = db.exec("SELECT id FROM polls WHERE post_id = ?", [postId]);
    if (poll.length > 0) {
      for (const v of poll[0].values) {
        const pollId = Number(v[0]);
        db.run("DELETE FROM poll_votes WHERE poll_id = ?", [pollId]);
        db.run("DELETE FROM poll_options WHERE poll_id = ?", [pollId]);
        db.run("DELETE FROM polls WHERE id = ?", [pollId]);
      }
    }
  } catch { /* noop */ }

  // 台帳・通報は投稿本体を残す参照なので、FK の SET NULL 指定どおり NULL に戻す（sql.js では FK が効かない）。
  // 放置すると削除済み投稿を指す台帳行・通報行が永遠に残る。
  try { db.run("UPDATE transactions SET related_post_id = NULL WHERE related_post_id = ?", [postId]); } catch { /* noop */ }
  try { db.run("UPDATE reports SET reported_post_id = NULL WHERE reported_post_id = ?", [postId]); } catch { /* noop */ }
  // 引用している投稿の quote_post_id を外す（存在しない投稿を指したままにしない）
  try { db.run("UPDATE posts SET quote_post_id = NULL WHERE quote_post_id = ?", [postId]); } catch { /* noop */ }
}

/** 指定ユーザーの全投稿の子データを削除する（投稿本体は呼び出し側で消す） */
export function purgePostsByUser(db: Database, userId: number): void {
  try {
    const rows = db.exec("SELECT id FROM posts WHERE user_id = ?", [userId]);
    if (rows.length > 0) {
      for (const v of rows[0].values) purgePostChildren(db, Number(v[0]));
    }
  } catch { /* noop */ }
}

/**
 * 退会時にユーザーに紐づくデータを一括削除する。
 * セッション・ログイン履歴・2FA の控えなど、認証系の残留も消す。
 */
export function purgeUserData(db: Database, userId: number): void {
  // 退会・管理削除でアバター/ヘッダー画像がアップロード置き場に残り続ける。
  // users 行は呼び出し側がこの直後に消すため、参照チェックの前に自分の参照を外し、
  // 他のユーザーや投稿が同じ URL を使っていない場合だけ実ファイルを消す。
  const userMedia: Array<string | null> = [];
  try {
    const rows = db.exec("SELECT avatar_url, header_url FROM users WHERE id = ?", [userId]);
    if (rows.length > 0) {
      for (const v of rows[0].values[0]) userMedia.push(typeof v === "string" ? v : null);
    }
  } catch { /* noop */ }
  try { db.run("UPDATE users SET avatar_url = NULL, header_url = NULL WHERE id = ?", [userId]); } catch { /* noop */ }
  // 自分が所有するリストを他ユーザーがフォロー・参加・ピンしている場合、
  // lists 本体を先に消すと list_followers/list_members/list_pins が list_id 参照の
  // 孤児として残る（sql.js は PRAGMA foreign_keys 既定オフで CASCADE が効かない）。
  try {
    const rows = db.exec("SELECT id FROM lists WHERE user_id = ?", [userId]);
    const listIds = rows.length > 0 ? rows[0].values.map((v) => Number(v[0])) : [];
    if (listIds.length > 0) {
      const inClause = listIds.map(() => "?").join(",");
      for (const t of ["list_followers", "list_members", "list_pins"]) {
        try { db.run("DELETE FROM " + t + " WHERE list_id IN (" + inClause + ")", listIds); } catch { /* noop */ }
      }
    }
  } catch { /* noop */ }
  // 非正規化カウンタ（posts.likes_count 等）は表示に直結するが、行を消すだけでは
  // 減らない。退会者のいいね・コメントが残存投稿の件数として残り続けるため、
  // 行削除の前に件数を差し引く（下限0）。
  const postCounterDec: Array<[string, string, string]> = [
    ["likes", "user_id", "likes_count"],
    ["dislikes", "user_id", "dislikes_count"],
    ["retweets", "user_id", "retweets_count"],
    ["post_views", "viewer_user_id", "views_count"],
    ["comments", "user_id", "comments_count"],
  ];
  for (const [t, ucol, col] of postCounterDec) {
    try {
      db.run(
        `UPDATE posts SET ${col} = MAX(${col} - (SELECT COUNT(*) FROM ${t} WHERE ${t}.post_id = posts.id AND ${t}.${ucol} = ?), 0) WHERE id IN (SELECT post_id FROM ${t} WHERE ${ucol} = ?)`,
        [userId, userId]
      );
    } catch { /* noop */ }
  }
  const commentCounterDec: Array<[string, string]> = [
    ["comment_likes", "likes_count"],
    ["comment_dislikes", "dislikes_count"],
    ["comment_retweets", "retweets_count"],
  ];
  for (const [t, col] of commentCounterDec) {
    try {
      db.run(
        `UPDATE comments SET ${col} = MAX(${col} - (SELECT COUNT(*) FROM ${t} WHERE ${t}.comment_id = comments.id AND ${t}.user_id = ?), 0) WHERE id IN (SELECT comment_id FROM ${t} WHERE user_id = ?)`,
        [userId, userId]
      );
    } catch { /* noop */ }
  }
  // 退会者の投票は poll_options.votes_count からも減算する（先に減算しないと simple リストの poll_votes 削除で票数が永久に残る）
  try {
    db.run(
      "UPDATE poll_options SET votes_count = MAX(votes_count - (SELECT COUNT(*) FROM poll_votes WHERE user_id = ? AND option_id = poll_options.id), 0) WHERE id IN (SELECT option_id FROM poll_votes WHERE user_id = ?)",
      [userId, userId]
    );
  } catch { /* noop */ }
  // 単純な user_id 列を持つテーブル
  const simple = [
    "sessions",
    "push_subscriptions",
    "login_history",
    "drafts",
    "search_history",
    "bookmarks",
    "bookmark_folders",
    "likes",
    "dislikes",
    "retweets",
    "comment_likes",
    "comment_dislikes",
    "comment_retweets",
    "comment_bookmarks",
    "comment_replies",
    "message_reactions",
    "conversation_participants",
    "list_members",
    "list_followers",
    "list_pins",
    "lists",
    "hashtag_follows",
    "daily_bonuses",
    "bets",
    "poll_votes",
    "ads",
    "wallets",
    "notification_settings",
    "subscriptions",
    "user_verifications",
    "oauth_accounts",
  ];
  for (const t of simple) {
    try { db.run(`DELETE FROM ${t} WHERE user_id = ?`, [userId]); } catch { /* noop */ }
  }
  // 列名が user_id でないテーブル。user_id で消すと "no such column" が握り潰され、
  // 退会したユーザーの金銭・取引・出品が孤児として残り続ける。
  const byColumn: Array<[string, string[]]> = [
    ["shop_gifts", ["sender_id", "receiver_id"]],
    ["idempotency_keys", ["user_id"]],
    ["ad_clicks", ["user_id"]],
    ["tips", ["sender_id", "receiver_id"]],
    ["transfers", ["sender_id", "receiver_id"]],
    ["coin_transfer_idempotency", ["sender_id", "receiver_id"]],
    ["transactions", ["user_id"]],
    ["handle_listings", ["seller_id"]],
    ["profile_views", ["profile_user_id", "viewer_user_id"]],
    ["post_views", ["viewer_user_id"]],
    ["reports", ["reporter_id", "reported_user_id"]],
    ["audit_logs", ["user_id", "target_user_id"]],
    ["follow_requests", ["requester_id", "target_id"]],
    ["user_blocks", ["user_id", "blocked_user_id"]],
    ["user_mutes", ["user_id", "muted_user_id"]],
  ];
  // 相手側の台帳・売却済み出品は消さず、参照だけNULL化する
  try { db.run("UPDATE transactions SET related_user_id = NULL WHERE related_user_id = ?", [userId]); } catch { /* noop */ }
  try { db.run("UPDATE handle_listings SET buyer_id = NULL WHERE buyer_id = ?", [userId]); } catch { /* noop */ }
  for (const [t, cols] of byColumn) {
    for (const col of cols) {
      try { db.run(`DELETE FROM ${t} WHERE ${col} = ?`, [userId]); } catch { /* noop */ }
    }
  }
  // follows は両方向
  try { db.run("DELETE FROM follows WHERE follower_id = ? OR following_id = ?", [userId, userId]); } catch { /* noop */ }
  // 通知は actor_id も
  try { db.run("DELETE FROM notifications WHERE user_id = ? OR actor_id = ?", [userId, userId]); } catch { /* noop */ }
  // メッセージ
  try { db.run("DELETE FROM message_reactions WHERE message_id IN (SELECT id FROM messages WHERE sender_id = ?)", [userId]); } catch { /* noop */ }
  try { db.run("DELETE FROM messages WHERE sender_id = ?", [userId]); } catch { /* noop */ }
  // 参加者が居なくなった会話と、その会話に残ったメッセージを片付ける
  try {
    db.run("DELETE FROM message_reactions WHERE message_id IN (SELECT id FROM messages WHERE conversation_id NOT IN (SELECT conversation_id FROM conversation_participants))");
    db.run("DELETE FROM messages WHERE conversation_id NOT IN (SELECT conversation_id FROM conversation_participants)");
    db.run("DELETE FROM conversations WHERE id NOT IN (SELECT conversation_id FROM conversation_participants)");
  } catch { /* noop */ }

  // 相手・メンバーが退会した場合、conversations 行だけが残り、
  // 会話一覧に相手不明（@unknown）のスレッドが永久に並ぶ。参加者が2人未満の
  // 会話は1対1・グループを問わずメッセージ・リアクションごと削除する。
  try {
    const orphanConversation = `SELECT c.id FROM conversations c
      WHERE (SELECT COUNT(*) FROM conversation_participants cp WHERE cp.conversation_id = c.id) < 2`;
    db.run(`DELETE FROM message_reactions WHERE message_id IN (SELECT id FROM messages WHERE conversation_id IN (${orphanConversation}))`);
    db.run(`DELETE FROM messages WHERE conversation_id IN (${orphanConversation})`);
    db.run(`DELETE FROM conversation_participants WHERE conversation_id IN (${orphanConversation})`);
    db.run(`DELETE FROM conversations WHERE id IN (${orphanConversation})`);
  } catch { /* noop */ }
  // 投稿本体（子データも消す）
  try {
    const rows = db.exec("SELECT id FROM posts WHERE user_id = ?", [userId]);
    if (rows.length > 0) {
      for (const v of rows[0].values) purgePostChildren(db, Number(v[0]));
    }
  } catch { /* noop */ }
  // 自分のコメントに他人が付けた子データ（いいね・返信・通知）も消す。
  // sql.js は PRAGMA foreign_keys が既定オフで ON DELETE CASCADE が効かないため、
  // コメント本体だけ消すと comment_likes 等が comment_id 参照の孤児として残る。
  try {
    const rows = db.exec("SELECT id FROM comments WHERE user_id = ?", [userId]);
    const commentIds = rows.length > 0 ? rows[0].values.map((v) => Number(v[0])) : [];
    if (commentIds.length > 0) {
      const inClause = commentIds.map(() => "?").join(",");
      for (const t of ["comment_likes", "comment_dislikes", "comment_retweets", "comment_bookmarks", "comment_replies"]) {
        try { db.run("DELETE FROM " + t + " WHERE comment_id IN (" + inClause + ")", commentIds); } catch { /* noop */ }
      }
      try { db.run("DELETE FROM notifications WHERE comment_id IN (" + inClause + ")", commentIds); } catch { /* noop */ }
    }
  } catch { /* noop */ }
  try { db.run("DELETE FROM comments WHERE user_id = ?", [userId]); } catch { /* noop */ }
  try { db.run("DELETE FROM posts WHERE user_id = ?", [userId]); } catch { /* noop */ }
  for (const url of userMedia) {
    if (!url) continue;
    try {
      if (isUploadReferenced(db, url)) continue;
      // data/uploads と public/uploads の両方に実ファイルがあり得るため両方消す
      // （配信が両方をフォールバックで探すので、片方残ると配信され続ける）。
      for (const resolved of resolveUploadPaths(url)) {
        try { fs.unlinkSync(resolved.absolutePath); } catch { /* 無ければよい */ }
        if (resolved.ledger) {
          try {
            db.run("DELETE FROM upload_files WHERE path = ?", [resolved.rel]);
          } catch { /* noop */ }
        }
      }
    } catch { /* noop */ }
  }
}
