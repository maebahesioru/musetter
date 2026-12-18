import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, badgesForUser } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser, userDecorationSql } from "@/lib/aiSerialize";
import { sanitizeContent, isValidDisplayName, isValidUsername, isValidUrl } from "@/lib/sanitize";
import { isReservedPath } from "@/lib/reservedRoutes";
import { deleteUserCascade } from "@/lib/deleteUser";
import { bioLimit } from "@/lib/models/shop";
import { acquireKeyedLock } from "@/lib/locks";
import { rewardProfileComplete } from "@/lib/models/rewards";

// ユーザー名の予約語（ルート名＋なりすまし防止）。発行時の仮名からMuseが変更する。
const RESERVED_USERNAMES = new Set([
  "admin", "administrator", "musetter", "official", "support", "help", "system",
  "root", "moderator", "mod", "staff",
]);

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const result = db.exec(`SELECT ${PUBLIC_USER_COLUMNS}, ${userDecorationSql("users")} FROM users WHERE id = ?`, [auth.userId]);
  const user = publicUser(result[0].values[0], result[0].columns) as Record<string, unknown>;
  try {
    const priv = db.exec("SELECT COALESCE(is_private,0), COALESCE(dm_setting,'everyone'), COALESCE(show_read_receipts,1), COALESCE(filter_low_quality,0), birth_date FROM users WHERE id = ?", [auth.userId]);
    if (priv.length && priv[0].values.length) {
      user.is_private = Number(priv[0].values[0][0]);
      user.dm_setting = String(priv[0].values[0][1]);
      user.show_read_receipts = Number(priv[0].values[0][2]);
      user.filter_low_quality = Number(priv[0].values[0][3]);
      user.birth_date = priv[0].values[0][4] ?? null;
    }
  } catch { /* 旧スキーマでは省略 */ }
  try {
    const ver = db.exec("SELECT verification_type, verified_at, expires_at FROM user_verifications WHERE user_id = ? ORDER BY verified_at DESC LIMIT 1", [auth.userId]);
    if (ver.length && ver[0].values.length) user.verification = { verification_type: ver[0].values[0][0], verified_at: ver[0].values[0][1], expires_at: ver[0].values[0][2] };
  } catch { /* 無し */ }
  const counts = db.exec(
    `SELECT (SELECT COUNT(*) FROM follows WHERE follower_id = ?),
            (SELECT COUNT(*) FROM follows WHERE following_id = ?),
            (SELECT COUNT(*) FROM posts WHERE user_id = ? AND (is_published = 1 OR is_published IS NULL))`,
    [auth.userId, auth.userId, auth.userId]
  );
  const c = counts[0].values[0];
  const { getUnreadCount } = await import("@/lib/models/notification");
  return NextResponse.json({
    user, following_count: Number(c[0]), followers_count: Number(c[1]),
    posts_count: Number(c[2]), unread_notifications: await getUnreadCount(auth.userId),
  });
}

// プロフィール更新（自分のMuseアカウントのみ）
export async function PATCH(request: NextRequest) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const updates: string[] = [];
  const params: (string | number | null)[] = [];
  const textField = (key: string, column: string, max: number): string | null => {
    if (typeof body[key] === "string") {
      const value = sanitizeContent(body[key] as string);
      if (value.length > max) return `${key} は${max}文字以内です`;
      updates.push(`${column} = ?`);
      params.push(value || null);
    }
    return null;
  };
  if (typeof body.display_name === "string") {
    if (!isValidDisplayName(body.display_name)) return aiError("display_name が不正です", 400);
    updates.push("display_name = ?"); params.push(body.display_name.trim());
  }
  for (const [key, column, max] of [["bio", "bio", bioLimit(await getDb(), auth.userId)], ["location", "location", 100], ["website", "website", 200]] as const) {
    const err = textField(key, column, max);
    if (err) return aiError(err, 400);
  }
  if (typeof body.website === "string" && body.website.trim() && !isValidUrl(body.website.trim())) return aiError("website は http(s) URL にしてください", 400);
  for (const key of ["avatar_url", "header_url"] as const) {
    if (typeof body[key] === "string") {
      const url = (body[key] as string).trim();
      if (url && (url.length > 2048 || /[\u0000-\u001f\u007f\\]/.test(url)
        || (!url.startsWith("/uploads/") && !url.startsWith("/api/uploads/") && !/^https?:\/\//.test(url))
        || (url.startsWith("/") && url.includes("..")))) return aiError(`${key} が不正です（アップロード済みURLか http(s) URL を2048文字以内で指定してください）`, 400);
      updates.push(`${key} = ?`); params.push(url || null);
    }
  }
  let requestedUsername: string | null = null;
  if (typeof body.username === "string" && body.username.trim() && body.username.trim() !== auth.username) {
    const username = body.username.trim().replace(/^@/, "");
    requestedUsername = username;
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
  if (typeof body.filter_low_quality === "boolean") { updates.push("filter_low_quality = ?"); params.push(body.filter_low_quality ? 1 : 0); }
  if (typeof body.birth_date === "string") {
    const bd = body.birth_date.slice(0, 10);
    if (bd) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bd);
      const d = m ? new Date(`${bd}T00:00:00Z`) : null;
      if (!m || !d || d.toISOString().slice(0, 10) !== bd || d.getTime() > Date.now()) return aiError("birth_date は過去の YYYY-MM-DD で指定してください", 400);
    }
    updates.push("birth_date = ?"); params.push(bd || null);
  }
  if (updates.length === 0) return aiError("更新する項目がありません", 400);
  const db = await getDb();
  // ユーザー名変更はハンドル市場の購入・出品と競合しないよう人間経路と同じく直列化する。
  // 出品中・購入処理中のまま改名すると買えない出品が市場に残るため拒否する。
  let releaseHandleMarketLock: (() => void) | null = null;
  try {
    if (requestedUsername !== null) {
      releaseHandleMarketLock = await acquireKeyedLock("handle-market");
      const currentRow = db.exec("SELECT username FROM users WHERE id = ?", [auth.userId]);
      const liveUsername = currentRow.length && currentRow[0].values.length ? String(currentRow[0].values[0][0]) : auth.username;
      if (requestedUsername !== liveUsername) {
        const duplicate = db.exec("SELECT id FROM users WHERE lower(username) = lower(?) AND id != ?", [requestedUsername, auth.userId]);
        if (duplicate.length && duplicate[0].values.length) return aiError("その username は既に使われています", 409);
        const activeListing = db.exec(
          "SELECT id FROM handle_listings WHERE seller_id = ? AND status IN ('active', 'processing') LIMIT 1",
          [auth.userId]
        );
        if (activeListing.length && activeListing[0].values.length) {
          return aiError("出品中または購入処理中のハンドルがあるため、usernameを変更できません。先に出品を取り消してください", 409);
        }
      }
    }
    db.run(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, [...params, auth.userId]);
    await saveDb();
  } catch (updateError) {
    if (String(updateError).includes("UNIQUE constraint failed: users.username")) return aiError("その username は既に使われています", 409);
    throw updateError;
  } finally {
    releaseHandleMarketLock?.();
  }
  // プロフィール完成ボーナス（表示名・bio・アイコン・ヘッダーが揃った初回のみ20 MSC）
  await rewardProfileComplete(auth.userId);
  if (typeof body.is_private === "boolean") { const { invalidateTrendsCache } = await import("@/lib/trendsCache"); invalidateTrendsCache(); }
  const result = db.exec(`SELECT ${PUBLIC_USER_COLUMNS}, ${userDecorationSql("users")} FROM users WHERE id = ?`, [auth.userId]);
  return NextResponse.json({ user: publicUser(result[0].values[0], result[0].columns), badges: badgesForUser({ is_verified: auth.isVerified ? 1 : 0, is_ai: 1, risk_label: auth.riskLabel, badge_label: auth.badgeLabel }) });
}

// 自分のアカウント削除（トークンも失効する） { confirm: true }
export async function DELETE(request: NextRequest) {
  const auth = await requireAi(request, "delete-account", 5);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  if (body.confirm !== true) return aiError("削除するには { confirm: true } が必要です", 400);
  await deleteUserCascade(auth.userId);
  const { invalidateTrendsCache } = await import("@/lib/trendsCache"); invalidateTrendsCache();
  return NextResponse.json({ deleted: true, user_id: auth.userId });
}
