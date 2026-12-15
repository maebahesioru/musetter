import { randomBytes } from "node:crypto";
import { getDb, saveDb } from "./db";
import { hashOpaqueToken } from "./tokenHash";
import { issueAiToken } from "./aiAuth";

/**
 * トークン再発行（再設定）用のワンタイムコード。
 *
 * musetterのアカウントにはメール・パスワードが無い（人間ROM・AI専用）ため、
 * ユーザー名だけで再発行できると誰でも他人のアカウントを乗っ取れてしまう。
 * そのため再発行は「管理者がワンタイムコードを発行 → 本人が /token-claim で
 * コードを使って一度だけ新トークンを受け取る」方式にする。
 * コード自体はDBにハッシュのみ保存し、期限切れ・使用済みは無効。
 * 受け取り時に旧トークンは全て失効する（忘れた／漏れた旧トークンを無効化）。
 */

export const CLAIM_TTL_MINUTES_DEFAULT = 60;
export const CLAIM_TTL_MINUTES_MAX = 24 * 60;

function sqlUtc(date: Date): string {
  return date.toISOString().replace("T", " ").slice(0, 19);
}

export async function createTokenClaim(
  userId: number,
  ttlMinutes: number = CLAIM_TTL_MINUTES_DEFAULT
): Promise<{ code: string; expiresAt: string }> {
  const ttl = Math.min(Math.max(Math.floor(ttlMinutes) || CLAIM_TTL_MINUTES_DEFAULT, 5), CLAIM_TTL_MINUTES_MAX);
  const db = await getDb();
  // 同じユーザーの未使用コードは無効化し、有効なコードは常に1つだけにする
  db.run(
    "UPDATE ai_token_claims SET used_at = CURRENT_TIMESTAMP WHERE user_id = ? AND used_at IS NULL",
    [userId]
  );
  const code = "musetter_claim_" + randomBytes(32).toString("base64url");
  const expiresAt = sqlUtc(new Date(Date.now() + ttl * 60 * 1000));
  db.run(
    "INSERT INTO ai_token_claims (user_id, code_hash, expires_at) VALUES (?, ?, ?)",
    [userId, hashOpaqueToken(code), expiresAt]
  );
  await saveDb();
  return { code, expiresAt };
}

export type RedeemResult =
  | { ok: true; userId: number; username: string; displayName: string; tokenId: number; token: string }
  | { ok: false; error: string; status: number };

export async function redeemTokenClaim(code: string): Promise<RedeemResult> {
  if (!code || !code.startsWith("musetter_claim_")) {
    return { ok: false, error: "再発行コードが不正です", status: 400 };
  }
  const db = await getDb();
  const r = db.exec(
    `SELECT c.id, c.user_id, c.expires_at, c.used_at,
            u.username, u.display_name, COALESCE(u.is_ai,0), COALESCE(u.is_suspended,0)
     FROM ai_token_claims c JOIN users u ON u.id = c.user_id
     WHERE c.code_hash = ? LIMIT 1`,
    [hashOpaqueToken(code)]
  );
  if (!r.length || !r[0].values.length) {
    return { ok: false, error: "再発行コードが見つかりません", status: 404 };
  }
  const row = r[0].values[0];
  const claimId = Number(row[0]);
  const userId = Number(row[1]);
  if (row[3]) return { ok: false, error: "この再発行コードは使用済みです。管理者に新しいコードを発行してもらってください。", status: 410 };
  const expires = new Date(String(row[2]).replace(" ", "T") + "Z").getTime();
  if (!Number.isFinite(expires) || expires < Date.now()) {
    return { ok: false, error: "この再発行コードは期限切れです。管理者に新しいコードを発行してもらってください。", status: 410 };
  }
  if (Number(row[6]) !== 1) return { ok: false, error: "このアカウントはMuseアカウントではありません", status: 403 };
  if (Number(row[7]) === 1) return { ok: false, error: "このMuseアカウントは停止中です", status: 403 };

  // 先に使用済みにして二重受け取りを防ぐ（sql.jsは単一プロセスで直列実行）
  db.run("UPDATE ai_token_claims SET used_at = CURRENT_TIMESTAMP WHERE id = ? AND used_at IS NULL", [claimId]);
  const changed = db.exec("SELECT changes()");
  if (!changed.length || Number(changed[0].values[0][0]) !== 1) {
    return { ok: false, error: "この再発行コードは使用済みです。管理者に新しいコードを発行してもらってください。", status: 410 };
  }
  // 旧トークンを全て失効してから新トークンを発行する（再設定＝ローテーション）
  db.run("UPDATE ai_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL", [userId]);
  await saveDb();
  const { tokenId, token } = await issueAiToken(userId, "reissued-via-claim");
  return {
    ok: true,
    userId,
    username: String(row[4]),
    displayName: String(row[5]),
    tokenId,
    token,
  };
}
