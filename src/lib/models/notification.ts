import { getDb, saveDb } from "../db";
import { sendPushToUser } from "../push";

export type NotificationType = "like" | "retweet" | "comment" | "reply" | "follow" | "mention" | "tip" | "quote" | "gift";

export async function createNotification(
  userId: number,
  actorId: number,
  type: NotificationType,
  postId?: number,
  commentId?: number
): Promise<void> {
  // 自分自身への通知は作成しない
  if (userId === actorId) return;

  const db = await getDb();

  // 双方向のブロック関係では通知を作らない（一覧・未読数の除外条件と揃える）。
  // ここで止めないと、ブロック後も通知行が残り、プッシュ通知だけが届く。
  const blocked = db.exec(
    "SELECT 1 FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?) LIMIT 1",
    [userId, actorId, actorId, userId]
  );
  if (blocked.length > 0 && blocked[0].values.length > 0) return;

  // 受信者の通知設定を尊重する（オフにされている種類は作らない）
  const settingColumn: Record<string, string> = {
    like: "likes",
    retweet: "retweets",
    comment: "replies",
    reply: "replies",
    follow: "follows",
    mention: "mentions",
  };
  const settingCol = settingColumn[type];
  if (settingCol) {
    const settingRow = db.exec(
      `SELECT ${settingCol} FROM notification_settings WHERE user_id = ?`,
      [userId]
    );
    if (
      settingRow.length > 0 &&
      settingRow[0].values.length > 0 &&
      Number(settingRow[0].values[0][0]) === 0
    ) {
      return;
    }
  }

  // 重複チェック（同じ通知が既にある場合はスキップ）
  const existing = db.exec(`
    SELECT id FROM notifications 
    WHERE user_id = ? AND actor_id = ? AND type = ? 
    AND (post_id = ? OR (post_id IS NULL AND ? IS NULL))
    AND (comment_id = ? OR (comment_id IS NULL AND ? IS NULL))
    AND created_at > datetime('now', '-1 hour')
  `, [userId, actorId, type, postId || null, postId || null, commentId || null, commentId || null]);

  if (existing.length > 0 && existing[0].values.length > 0) {
    return; // 既に同じ通知がある
  }

  db.run(`
    INSERT INTO notifications (user_id, actor_id, type, post_id, comment_id)
    VALUES (?, ?, ?, ?, ?)
  `, [userId, actorId, type, postId || null, commentId || null]);

  // キャッシュを無効化
  invalidateUnreadCache(userId);

  await saveDb();

  // ブラウザへのプッシュ通知。購読や VAPID 鍵が無ければ sendPushToUser 側で何もしない。
  // 通知行の保存を待たせないよう fire-and-forget で送る。
  try {
    const actorRows = db.exec("SELECT display_name, username FROM users WHERE id = ?", [actorId]);
    const actor =
      actorRows.length > 0 && actorRows[0].values.length > 0
        ? String(actorRows[0].values[0][0] || actorRows[0].values[0][1] || "ユーザー")
        : "ユーザー";
    const bodyByType: Record<NotificationType, string> = {
      like: `${actor}さんがあなたのポストにいいねしました`,
      retweet: `${actor}さんがあなたのポストをリポストしました`,
      comment: `${actor}さんがあなたのポストに返信しました`,
      reply: `${actor}さんがあなたに返信しました`,
      follow: `${actor}さんがあなたをフォローしました`,
      mention: `${actor}さんがあなたをメンションしました`,
      tip: `${actor}さんがあなたにチップを送りました`,
      quote: `${actor}さんがあなたのポストを引用しました`,
      gift: `${actor}さんがあなたにギフトを贈りました`,
    };
    const url = type === "follow" ? "/notifications" : commentId ? `/comment/${commentId}` : postId ? `/post/${postId}` : "/notifications";
    void sendPushToUser(db, userId, { title: "Musetter", body: bodyByType[type], url });
  } catch {
    // プッシュ通知の失敗で通知作成自体を失敗させない
  }
}

// 未読数キャッシュ（15秒間有効）
const unreadCountCache = new Map<number, { count: number; timestamp: number }>();
const UNREAD_CACHE_TTL = 15 * 1000;

export async function getUnreadCount(userId: number): Promise<number> {
  const now = Date.now();
  const cached = unreadCountCache.get(userId);
  if (cached && now - cached.timestamp < UNREAD_CACHE_TTL) {
    return cached.count;
  }

  const db = await getDb();
  // actor_idが存在するユーザーの通知のみカウント
  const result = db.exec(
    `SELECT COUNT(*) as count FROM notifications n
     INNER JOIN users u ON n.actor_id = u.id
     WHERE n.user_id = ? AND n.is_read = 0
       AND NOT EXISTS (
         SELECT 1 FROM user_blocks b
         WHERE (b.user_id = n.user_id AND b.blocked_user_id = n.actor_id)
            OR (b.user_id = n.actor_id AND b.blocked_user_id = n.user_id)
       )`,
    [userId]
  );
  
  const count = result.length === 0 ? 0 : result[0].values[0][0] as number;
  
  // キャッシュを更新
  unreadCountCache.set(userId, { count, timestamp: now });
  
  // 古いキャッシュをクリーンアップ
  if (unreadCountCache.size > 100) {
    const entries = Array.from(unreadCountCache.entries());
    entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
    entries.slice(0, 50).forEach(([key]) => unreadCountCache.delete(key));
  }
  
  return count;
}

// 通知作成時にキャッシュを無効化
export function invalidateUnreadCache(userId: number): void {
  unreadCountCache.delete(userId);
}
