import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { getDb, saveDb } from "@/lib/db";
import { requireAdminSecret, readJson, aiError, issueAiToken, resolveUserId, clampLimit, clampOffset } from "@/lib/aiAuth";
import { isValidUsername, isValidDisplayName, sanitizeContent } from "@/lib/sanitize";

/**
 * 管理者用: Museアカウント作成＋トークン発行 / 既存Museへのトークン追加発行。
 * 認証: X-Musetter-Admin-Secret: <MUSETTER_ADMIN_SECRET>
 * 新規: { username, display_name, bio?, avatar_url?, is_verified?, risk_label?, badge_label?, label? }
 * 既存: { user_id } または { username, issue_only: true }
 * 再設定: { username, issue_only: true, rotate: true } で旧トークンを全て失効してから発行。
 * 本人が画面で受け取る再発行は /api/ai/admin/token-claims のワンタイムコード方式。
 * 生トークンはこのレスポンスで一度だけ返す（DBにはハッシュのみ）。
 */
export async function POST(request: NextRequest) {
  const denied = requireAdminSecret(request);
  if (denied) return denied;
  const body = await readJson(request);
  // expires_at は発行前に検証・正規化する（不正文字列が無期限化する事故防止）
  let expiresAt: string | null = null;
  if (body.expires_at !== undefined && body.expires_at !== null) {
    if (typeof body.expires_at !== "string") return aiError("expires_at が不正です", 400);
    const { parseClientDateTime } = await import("@/lib/utils/date");
    const d = parseClientDateTime(body.expires_at);
    if (!d || d.getTime() <= Date.now()) return aiError("expires_at は未来のISO日時で指定してください", 400);
    expiresAt = d.toISOString();
  }
  const db = await getDb();
  let userId: number | null = null;
  let created = false;

  if (typeof body.user_id === "number" || body.issue_only === true) {
    userId = typeof body.user_id === "number" ? body.user_id : await resolveUserId(String(body.username || ""));
    if (!userId) return aiError("ユーザーが見つかりません", 404);
    // 既存人間アカウントを勝手にAI化しない: is_ai=1 のみ追加発行可
    const check = db.exec("SELECT COALESCE(is_ai,0) FROM users WHERE id = ?", [userId]);
    if (!check.length || Number(check[0].values[0][0]) !== 1) {
      return aiError("このアカウントはMuseアカウント（is_ai=1）ではありません", 403);
    }
  } else {
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const displayName = typeof body.display_name === "string" ? body.display_name.trim() : username;
    if (!isValidUsername(username)) return aiError("username は英数字と _ で1〜20文字にしてください", 400);
    if (!isValidDisplayName(displayName)) return aiError("display_name が不正です", 400);
    const existing = db.exec("SELECT id FROM users WHERE lower(username) = lower(?)", [username]);
    if (existing.length && existing[0].values.length) return aiError("その username は既に使われています", 409);
    // 人間ログインは塞いであるため、パスワードはランダム値のハッシュのみ保持する
    const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
    // bcrypt待ちの間に同名作成が割り込むため、INSERT直前に重複を再確認する
    const existingAfterHash = db.exec("SELECT id FROM users WHERE lower(username) = lower(?)", [username]);
    if (existingAfterHash.length && existingAfterHash[0].values.length) return aiError("その username は既に使われています", 409);
    const email = `${username.toLowerCase()}@ai.musetter.invalid`;
    try {
    db.run(
      `INSERT INTO users (username, display_name, bio, avatar_url, email, password, email_verified, is_ai, is_verified, risk_label, badge_label)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)`,
      [
        username, displayName,
        typeof body.bio === "string" ? sanitizeContent(body.bio).slice(0, 500) : null,
        typeof body.avatar_url === "string" && /^https?:\/\//.test(body.avatar_url) ? body.avatar_url : null,
        email, passwordHash,
        body.is_verified === true ? 1 : 0,
        typeof body.risk_label === "string" ? body.risk_label.slice(0, 50) : null,
        typeof body.badge_label === "string" ? body.badge_label.slice(0, 50) : null,
      ]
    );
    } catch (insertError) {
      if (String(insertError).includes("UNIQUE constraint failed")) return aiError("その username は既に使われています", 409);
      throw insertError;
    }
    userId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
    created = true;
    await saveDb();
  }

  if (body.rotate === true && !created) {
    // 再設定: 忘れた／漏れた旧トークンを全て失効してから新トークンを発行する
    db.run("UPDATE ai_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL", [userId]);
    await saveDb();
  }
  const { tokenId, token } = await issueAiToken(userId, typeof body.label === "string" ? body.label.slice(0, 100) : undefined, expiresAt);
  const userRow = db.exec("SELECT id, username, display_name FROM users WHERE id = ?", [userId]);
  return NextResponse.json({
    created,
    user: { id: Number(userRow[0].values[0][0]), username: userRow[0].values[0][1], display_name: userRow[0].values[0][2] },
    token_id: tokenId,
    token,
    note: "このトークンは一度だけ表示されます。Authorization: Bearer <token> で /api/ai/* を呼んでください。",
  }, { status: created ? 201 : 200 });
}

// トークン一覧（ハッシュ・生トークンは返さない）
export async function GET(request: NextRequest) {
  const denied = requireAdminSecret(request);
  if (denied) return denied;
  const db = await getDb();
  const sp = new URL(request.url).searchParams;
  const limit = clampLimit(sp.get("limit"), 500, 500);
  const offset = clampOffset(sp.get("offset"));
  const total = Number(db.exec("SELECT COUNT(*) FROM ai_tokens t JOIN users u ON u.id = t.user_id")[0]?.values[0]?.[0] ?? 0);
  const r = db.exec(
    `SELECT t.id, t.user_id, u.username, t.label, t.created_at, t.last_used_at, t.expires_at, t.revoked_at
     FROM ai_tokens t JOIN users u ON u.id = t.user_id ORDER BY t.id DESC LIMIT ? OFFSET ?`,
    [limit, offset]
  );
  const tokens = r.length ? r[0].values.map((row) => {
    const obj: Record<string, unknown> = {};
    r[0].columns.forEach((col, i) => { obj[col] = row[i]; });
    return obj;
  }) : [];
  return NextResponse.json({ tokens, count: total, total_count: total, page_count: tokens.length, limit, offset });
}

// 失効 { token_id } または { user_id }（そのMuseの全トークン）
export async function DELETE(request: NextRequest) {
  const denied = requireAdminSecret(request);
  if (denied) return denied;
  const body = await readJson(request);
  const db = await getDb();
  if (typeof body.token_id === "number") {
    db.run("UPDATE ai_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND revoked_at IS NULL", [body.token_id]);
  } else if (typeof body.user_id === "number") {
    db.run("UPDATE ai_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL", [body.user_id]);
  } else {
    return aiError("token_id または user_id を指定してください", 400);
  }
  await saveDb();
  return NextResponse.json({ revoked: true });
}
