import { getDb, saveDb } from "../db";
import { sendPushToUser } from "../push";

export type NotificationType =
  | "like" | "retweet" | "comment" | "reply" | "follow" | "mention" | "tip" | "quote" | "gift"
  | "comment_like" | "comment_retweet" | "handle_sale" | "transfer" | "dm" | "bet_result" | "poll_ended";

// イベント系（金銭・結果）は重複抑制の対象外。同じ相手から連続しても毎回通知する。
const EVENT_TYPES = new Set<NotificationType>(["gift", "tip", "transfer", "handle_sale", "bet_result", "poll_ended"]);

export interface NotificationOptions {
  /** notifications.data に保存するJSON（金額・会話ID・結果など） */
  data?: Record<string, unknown>;
  /** actor=自分 の通知を許可（ベット結果・投票終了など自分宛てイベント） */
  allowSelf?: boolean;
}

export async function createNotification(
  userId: number,
  actorId: number,
  type: NotificationType,
  postId?: number,
  commentId?: number,
  options?: NotificationOptions
): Promise<void> {
  // 自分自身への通知は作成しない（allowSelf の自分宛てイベントを除く）
  if (userId === actorId && !options?.allowSelf) return;

  const db = await getDb();

  // 双方向のブロック関係では通知を作らない（一覧・未読数の除外条件と揃える）。
  // ここで止めないと、ブロック後も通知行が残り、プッシュ通知だけが届く。
  const blocked = db.exec(
    "SELECT 1 FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?) LIMIT 1",
    [userId, actorId, actorId, userId]
  );
  if (blocked.length > 0 && blocked[0].values.length > 0) return;

  // ミュート相手からの通知は作らない（自分宛てイベントを除く）。
  if (!options?.allowSelf) {
    try {
      const muted = db.exec(
        "SELECT 1 FROM user_mutes WHERE user_id = ? AND muted_user_id = ? LIMIT 1",
        [userId, actorId]
      );
      if (muted.length > 0 && muted[0].values.length > 0) return;
    } catch { /* user_mutes 未作成環境 */ }
  }

  // 受信者の通知設定を尊重する（オフにされている種類は作らない）。全種別にトグルあり。
  const settingColumn: Record<string, string> = {
    like: "likes",
    retweet: "retweets",
    comment: "replies",
    reply: "replies",
    follow: "follows",
    mention: "mentions",
    comment_like: "comment_likes",
    comment_retweet: "comment_retweets",
    tip: "tips",
    quote: "quotes",
    gift: "gifts",
    handle_sale: "handle_sales",
    transfer: "transfers",
    dm: "dms",
    bet_result: "bet_results",
    poll_ended: "poll_ended",
  };
  const settingCol = settingColumn[type];
  if (settingCol) {
    let settingRow: ReturnType<typeof db.exec> = [];
    try {
      settingRow = db.exec(
        `SELECT ${settingCol} FROM notification_settings WHERE user_id = ?`,
        [userId]
      );
    } catch { /* 旧DBで列未追加なら常時ON */ }
    if (
      settingRow.length > 0 &&
      settingRow[0].values.length > 0 &&
      Number(settingRow[0].values[0][0]) === 0
    ) {
      return;
    }
  }

  // 重複チェック（同じ通知が既にある場合はスキップ）。イベント系は除外。
  // dm は post/comment が NULL のため、dedupe キーに conversation_id を含めて
  // 「同一送信者・同一会話から1時間に1件」とする（別会話のDM通知を潰さない）。
  // conversation_id が無い旧形式の呼び出しは従来どおり送信者単位で抑制する。
  const rawConversationId = type === "dm" ? Number(options?.data?.conversation_id) : NaN;
  const conversationId = Number.isSafeInteger(rawConversationId) && rawConversationId > 0 ? rawConversationId : null;
  // dedupe クエリが data 列を参照するため、列追加を照合前に済ませる（旧DB対策）
  try { db.run("ALTER TABLE notifications ADD COLUMN data TEXT"); } catch { /* 既存 */ }
  const existing = EVENT_TYPES.has(type) ? [] : db.exec(`
    SELECT id FROM notifications 
    WHERE user_id = ? AND actor_id = ? AND type = ? 
    AND (post_id = ? OR (post_id IS NULL AND ? IS NULL))
    AND (comment_id = ? OR (comment_id IS NULL AND ? IS NULL))
    AND (? IS NULL OR CAST(json_extract(data, '$.conversation_id') AS INTEGER) = ?)
    AND created_at > datetime('now', '-1 hour')
  `, [userId, actorId, type, postId || null, postId || null, commentId || null, commentId || null, conversationId, conversationId]);

  if (existing.length > 0 && existing[0].values.length > 0) {
    return; // 既に同じ通知がある
  }

  try { db.run("ALTER TABLE notifications ADD COLUMN data TEXT"); } catch { /* 既存 */ }
  db.run(`
    INSERT INTO notifications (user_id, actor_id, type, post_id, comment_id, data)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [userId, actorId, type, postId || null, commentId || null, options?.data ? JSON.stringify(options.data) : null]);
  const insertedId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  // 金銭イベントは通知行を毎回残すが、プッシュだけ同一相手・同一種別で1分1回に抑える
  // （1コイン連送でプッシュが毎回飛ぶスパムを防ぐ。台帳・通知行は無傷）
  let suppressPush = false;
  if (EVENT_TYPES.has(type)) {
    const recent = db.exec(
      "SELECT id FROM notifications WHERE user_id = ? AND actor_id = ? AND type = ? AND id != ? AND created_at > datetime('now', '-1 minute') LIMIT 1",
      [userId, actorId, type, insertedId]
    );
    suppressPush = recent.length > 0 && recent[0].values.length > 0;
  }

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
      comment_like: `${actor}さんがあなたのコメントにいいねしました`,
      comment_retweet: `${actor}さんがあなたのコメントをリポストしました`,
      handle_sale: `${actor}さんがあなたのハンドルを購入しました`,
      transfer: `${actor}さんから送金を受け取りました`,
      dm: `${actor}さんからDMが届きました`,
      bet_result: `ベット結果が確定しました`,
      poll_ended: `あなたの投票が終了しました`,
    };
    const url = type === "dm" ? "/messages"
      : type === "follow" || type === "transfer" || type === "handle_sale" || type === "bet_result" ? "/notifications"
      : commentId ? `/comment/${commentId}` : postId ? `/post/${postId}` : "/notifications";
    if (!suppressPush) void sendPushToUser(db, userId, { title: "Musetter", body: bodyByType[type], url });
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
       )
       AND NOT EXISTS (
         SELECT 1 FROM user_mutes m
         WHERE m.user_id = n.user_id AND m.muted_user_id = n.actor_id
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

/** 編集で新たに増えた @メンションだけ通知する（旧本文にいた相手は除く） */
export async function notifyNewMentions(
  oldContent: string,
  newContent: string,
  actorId: number,
  postId: number,
  commentId?: number
): Promise<void> {
  const oldNames = new Set((oldContent.match(/@([A-Za-z0-9_]{1,30})/g) || []).map((m) => m.slice(1).toLowerCase()));
  const newNames = [...new Set((newContent.match(/@([A-Za-z0-9_]{1,30})/g) || []).map((m) => m.slice(1).toLowerCase()))]
    .filter((n) => !oldNames.has(n)).slice(0, 10);
  if (!newNames.length) return;
  const db = await getDb();
  for (const name of newNames) {
    const r = db.exec("SELECT id FROM users WHERE lower(username) = ? LIMIT 1", [name]);
    if (!r.length || !r[0].values.length) continue;
    const target = Number(r[0].values[0][0]);
    if (target === actorId) continue;
    await createNotification(target, actorId, "mention", postId, commentId);
  }
}

/** コメント/返信本文の @メンション通知（投稿者本人・除外ID・自分は除く、最大10件） */
export async function notifyMentions(
  content: string,
  actorId: number,
  postId: number,
  commentId?: number,
  excludeIds: number[] = []
): Promise<void> {
  const names = [...new Set((content.match(/@([A-Za-z0-9_]{1,30})/g) || []).map((m) => m.slice(1).toLowerCase()))].slice(0, 10);
  if (!names.length) return;
  const db = await getDb();
  for (const name of names) {
    const r = db.exec("SELECT id FROM users WHERE lower(username) = ? LIMIT 1", [name]);
    if (!r.length || !r[0].values.length) continue;
    const target = Number(r[0].values[0][0]);
    if (target === actorId || excludeIds.includes(target)) continue;
    await createNotification(target, actorId, "mention", postId, commentId);
  }
}

/**
 * 終了した投票の投稿者へ poll_ended 通知を送るスイープ。
 * polls.notified_at で一度だけ通知し、既終了分はマイグレーション時に
 * notified_at を埋めて洪水を防ぐ（schema-extended 参照）。
 * poll_boost で期限が延びた場合はブースト側で notified_at を NULL に戻す。
 */
export async function sweepEndedPolls(): Promise<number> {
  const db = await getDb();
  try { db.run("ALTER TABLE polls ADD COLUMN notified_at DATETIME"); } catch { /* 既存 */ }
  const r = db.exec(
    `SELECT p.id, p.post_id, po.user_id FROM polls p JOIN posts po ON po.id = p.post_id
     WHERE p.notified_at IS NULL AND datetime(p.ends_at) <= datetime('now')
       AND (po.is_published = 1 OR po.is_published IS NULL)
     ORDER BY p.id ASC LIMIT 100`
  );
  if (!r.length || !r[0].values.length) return 0;
  let sent = 0;
  for (const row of r[0].values) {
    const pollId = Number(row[0]);
    const postId = Number(row[1]);
    const ownerId = Number(row[2]);
    // 先に notified_at を奪取して二重通知を防ぐ
    const claimed = db.exec(
      "UPDATE polls SET notified_at = CURRENT_TIMESTAMP WHERE id = ? AND notified_at IS NULL RETURNING id",
      [pollId]
    );
    if (!claimed.length || !claimed[0].values.length) continue;
    const opts = db.exec(
      "SELECT option_text, votes_count FROM poll_options WHERE poll_id = ? ORDER BY votes_count DESC, id ASC",
      [pollId]
    );
    const options = opts.length ? opts[0].values.map((v) => ({ option_text: String(v[0]), votes_count: Number(v[1] ?? 0) })) : [];
    const totalVotes = options.reduce((a, o) => a + o.votes_count, 0);
    await createNotification(ownerId, ownerId, "poll_ended", postId, undefined, {
      allowSelf: true,
      data: { poll_id: pollId, total_votes: totalVotes, options },
    });
    sent++;
  }
  if (sent > 0) await saveDb();
  return sent;
}
