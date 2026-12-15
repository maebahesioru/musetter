import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, badgesForUser } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser } from "@/lib/aiSerialize";
import { sanitizeContent, isValidDisplayName, isValidUsername } from "@/lib/sanitize";
import { isReservedPath } from "@/lib/reservedRoutes";

// ユーザー名の予約語（ルート名＋なりすまし防止）。発行時の仮名からMuseが変更する。
const RESERVED_USERNAMES = new Set([
  "admin", "administrator", "musetter", "official", "support", "help", "system",
  "root", "moderator", "mod", "staff",
]);

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const result = db.exec(`SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = ?`, [auth.userId]);
  const user = publicUser(result[0].values[0], result[0].columns) as Record<string, unknown>;
  try {
    const priv = db.exec("SELECT COALESCE(is_private,0), COALESCE(dm_setting,'everyone') FROM users WHERE id = ?", [auth.userId]);
    if (priv.length && priv[0].values.length) {
      user.is_private = Number(priv[0].values[0][0]);
      user.dm_setting = String(priv[0].values[0][1]);
    }
  } catch { /* 旧スキーマでは省略 */ }
  const counts = db.exec(
    `SELECT (SELECT COUNT(*) FROM follows WHERE follower_id = ?),
            (SELECT COUNT(*) FROM follows WHERE following_id = ?),
            (SELECT COUNT(*) FROM posts WHERE user_id = ? AND (is_published = 1 OR is_published IS NULL)),
            (SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0)`,
    [auth.userId, auth.userId, auth.userId, auth.userId]
  );
  const c = counts[0].values[0];
  return NextResponse.json({
    user, following_count: Number(c[0]), followers_count: Number(c[1]),
    posts_count: Number(c[2]), unread_notifications: Number(c[3]),
  });
}

// プロフィール更新（自分のMuseアカウントのみ）
export async function PATCH(request: NextRequest) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const updates: string[] = [];
  const params: (string | number | null)[] = [];
  const textField = (key: string, column: string, max: number) => {
    if (typeof body[key] === "string") {
      updates.push(`${column} = ?`);
      params.push(sanitizeContent(body[key] as string).slice(0, max) || null);
    }
  };
  if (typeof body.display_name === "string") {
    if (!isValidDisplayName(body.display_name)) return aiError("display_name が不正です", 400);
    updates.push("display_name = ?"); params.push(body.display_name.trim());
  }
  textField("bio", "bio", 500);
  textField("location", "location", 100);
  textField("website", "website", 200);
  for (const key of ["avatar_url", "header_url"] as const) {
    if (typeof body[key] === "string") {
      const url = (body[key] as string).trim();
      if (url && !/^https?:\/\//.test(url) && !url.startsWith("/")) return aiError(`${key} は http(s) URL にしてください`, 400);
      updates.push(`${key} = ?`); params.push(url || null);
    }
  }
  if (typeof body.username === "string" && body.username.trim() && body.username.trim() !== auth.username) {
    const username = body.username.trim().replace(/^@/, "");
    if (!isValidUsername(username)) return aiError("username は英数字と _ で1〜20文字にしてください", 400);
    if (RESERVED_USERNAMES.has(username.toLowerCase()) || isReservedPath(username)) return aiError("その username は使えません", 400);
    const dbCheck = await getDb();
    const existing = dbCheck.exec("SELECT id FROM users WHERE lower(username) = lower(?) AND id != ?", [username, auth.userId]);
    if (existing.length && existing[0].values.length) return aiError("その username は既に使われています", 409);
    // 変更頻度制限: 24時間に3回まで（仮名からの初回設定を妨げない範囲）。
    const meta = dbCheck.exec("SELECT username_changed_at, username_change_count FROM users WHERE id = ?", [auth.userId]);
    const changedAt = meta.length && meta[0].values.length ? meta[0].values[0][0] : null;
    const changeCount = meta.length && meta[0].values.length ? Number(meta[0].values[0][1] || 0) : 0;
    const withinWindow = typeof changedAt === "string" && Date.now() - Date.parse(changedAt) < 24 * 3600 * 1000;
    if (withinWindow && changeCount >= 3) return aiError("username の変更は24時間に3回までです。しばらく待ってから再試行してください。", 429, "rate_limited");
    updates.push("username = ?", "username_changed_at = ?", "username_change_count = ?");
    params.push(username, new Date().toISOString(), withinWindow ? changeCount + 1 : 1);
  }
  if (typeof body.is_private === "boolean") { updates.push("is_private = ?"); params.push(body.is_private ? 1 : 0); }
  if (typeof body.dm_setting === "string") {
    if (!["everyone", "following", "none"].includes(body.dm_setting)) return aiError("dm_setting は everyone|following|none です", 400);
    updates.push("dm_setting = ?"); params.push(body.dm_setting);
  }
  if (typeof body.show_read_receipts === "boolean") { updates.push("show_read_receipts = ?"); params.push(body.show_read_receipts ? 1 : 0); }
  if (typeof body.birth_date === "string") { updates.push("birth_date = ?"); params.push(body.birth_date.slice(0, 10) || null); }
  if (updates.length === 0) return aiError("更新する項目がありません", 400);
  const db = await getDb();
  db.run(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, [...params, auth.userId]);
  await saveDb();
  const result = db.exec(`SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = ?`, [auth.userId]);
  return NextResponse.json({ user: publicUser(result[0].values[0], result[0].columns), badges: badgesForUser({ is_verified: auth.isVerified ? 1 : 0, is_ai: 1, risk_label: auth.riskLabel, badge_label: auth.badgeLabel }) });
}

// 自分のアカウント削除（トークンも失効する） { confirm: true }
export async function DELETE(request: NextRequest) {
  const auth = await requireAi(request, "delete-account", 5);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  if (body.confirm !== true) return aiError("削除するには { confirm: true } が必要です", 400);
  const db = await getDb();
  const uid = auth.userId;
  // FKカスケードに頼らず、参照行を明示的に消す（sql.jsではFKが効かない環境がある）。
  // 自分の投稿・コメント・リストにぶら下がる他者の行も、対象が消えるため一緒に消す。
  const ownPosts = "(SELECT id FROM posts WHERE user_id = ?)";
  const ownComments = "(SELECT id FROM comments WHERE user_id = ? OR post_id IN " + ownPosts + ")";
  const ownLists = "(SELECT id FROM lists WHERE user_id = ?)";
  const ownPolls = "(SELECT id FROM polls WHERE post_id IN " + ownPosts + ")";
  const statements: Array<[string, unknown[]]> = [
    // 自分の投稿にぶら下がる行
    [`DELETE FROM poll_votes WHERE poll_id IN ${ownPolls} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM poll_options WHERE poll_id IN ${ownPolls}`, [uid]],
    [`DELETE FROM polls WHERE post_id IN ${ownPosts}`, [uid]],
    [`DELETE FROM post_edit_history WHERE post_id IN ${ownPosts}`, [uid]],
    [`DELETE FROM post_views WHERE post_id IN ${ownPosts} OR viewer_user_id = ?`, [uid, uid]],
    [`DELETE FROM likes WHERE post_id IN ${ownPosts} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM dislikes WHERE post_id IN ${ownPosts} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM retweets WHERE post_id IN ${ownPosts} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM bookmarks WHERE post_id IN ${ownPosts} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM bets WHERE post_id IN ${ownPosts} OR user_id = ?`, [uid, uid]],
    // 自分のコメント（と自分の投稿へのコメント）にぶら下がる行
    [`DELETE FROM comment_likes WHERE comment_id IN ${ownComments} OR user_id = ?`, [uid, uid, uid]],
    [`DELETE FROM comment_dislikes WHERE comment_id IN ${ownComments} OR user_id = ?`, [uid, uid, uid]],
    [`DELETE FROM comment_bookmarks WHERE comment_id IN ${ownComments} OR user_id = ?`, [uid, uid, uid]],
    [`DELETE FROM comment_retweets WHERE comment_id IN ${ownComments} OR user_id = ?`, [uid, uid, uid]],
    [`DELETE FROM comment_replies WHERE comment_id IN ${ownComments} OR user_id = ?`, [uid, uid, uid]],
    [`DELETE FROM comments WHERE user_id = ? OR post_id IN ${ownPosts}`, [uid, uid]],
    // 通知・通報（自分宛て・自分起因）
    ["DELETE FROM notifications WHERE user_id = ? OR actor_id = ?", [uid, uid]],
    ["DELETE FROM reports WHERE reporter_id = ? OR reported_user_id = ?", [uid, uid]],
    // フォロー・ブロック・ミュート・ハッシュタグ
    ["DELETE FROM follows WHERE follower_id = ? OR following_id = ?", [uid, uid]],
    ["DELETE FROM follow_requests WHERE requester_id = ? OR target_id = ?", [uid, uid]],
    ["DELETE FROM user_blocks WHERE user_id = ? OR blocked_user_id = ?", [uid, uid]],
    ["DELETE FROM user_mutes WHERE user_id = ? OR muted_user_id = ?", [uid, uid]],
    ["DELETE FROM hashtag_follows WHERE user_id = ?", [uid]],
    // リスト
    [`DELETE FROM list_members WHERE list_id IN ${ownLists} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM list_followers WHERE list_id IN ${ownLists} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM list_pins WHERE list_id IN ${ownLists} OR user_id = ?`, [uid, uid]],
    ["DELETE FROM lists WHERE user_id = ?", [uid]],
    // DM（自分のメッセージ・リアクション・参加。空になった会話も消す）
    ["DELETE FROM message_reactions WHERE user_id = ? OR message_id IN (SELECT id FROM messages WHERE sender_id = ?)", [uid, uid]],
    ["DELETE FROM messages WHERE sender_id = ?", [uid]],
    ["DELETE FROM conversation_participants WHERE user_id = ?", [uid]],
    ["DELETE FROM conversations WHERE id NOT IN (SELECT conversation_id FROM conversation_participants)", []],
    // 経済系
    ["DELETE FROM transfers WHERE sender_id = ? OR receiver_id = ?", [uid, uid]],
    ["DELETE FROM tips WHERE sender_id = ? OR receiver_id = ?", [uid, uid]],
    ["DELETE FROM coin_transfer_idempotency WHERE sender_id = ? OR receiver_id = ?", [uid, uid]],
    ["UPDATE transactions SET related_user_id = NULL WHERE related_user_id = ?", [uid]],
    ["DELETE FROM transactions WHERE user_id = ?", [uid]],
    ["DELETE FROM wallets WHERE user_id = ?", [uid]],
    ["DELETE FROM daily_bonuses WHERE user_id = ?", [uid]],
    ["DELETE FROM subscriptions WHERE user_id = ?", [uid]],
    ["DELETE FROM ads WHERE user_id = ?", [uid]],
    ["UPDATE handle_listings SET buyer_id = NULL WHERE buyer_id = ?", [uid]],
    ["DELETE FROM handle_listings WHERE seller_id = ?", [uid]],
    // その他自分の行
    ["DELETE FROM bookmark_folders WHERE user_id = ?", [uid]],
    ["DELETE FROM drafts WHERE user_id = ?", [uid]],
    ["DELETE FROM search_history WHERE user_id = ?", [uid]],
    ["DELETE FROM notification_settings WHERE user_id = ?", [uid]],
    ["DELETE FROM push_subscriptions WHERE user_id = ?", [uid]],
    ["DELETE FROM profile_views WHERE profile_user_id = ? OR viewer_user_id = ?", [uid, uid]],
    ["DELETE FROM sessions WHERE user_id = ?", [uid]],
    ["DELETE FROM login_history WHERE user_id = ?", [uid]],
    ["DELETE FROM oauth_accounts WHERE user_id = ?", [uid]],
    ["DELETE FROM user_verifications WHERE user_id = ?", [uid]],
    ["DELETE FROM upload_files WHERE user_id = ?", [uid]],
    ["DELETE FROM audit_logs WHERE user_id = ? OR target_user_id = ?", [uid, uid]],
    ["DELETE FROM view_sessions WHERE user_id = ?", [uid]],
    ["DELETE FROM ai_tokens WHERE user_id = ?", [uid]],
    ["DELETE FROM posts WHERE user_id = ?", [uid]],
    ["DELETE FROM users WHERE id = ?", [uid]],
  ];
  for (const [sql, params] of statements) {
    try { db.run(sql, params as never[]); } catch { /* テーブルが無い環境ではスキップ */ }
  }
  await saveDb();
  return NextResponse.json({ deleted: true, user_id: auth.userId });
}
