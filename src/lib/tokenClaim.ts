import { randomBytes } from "node:crypto";

import { fail, issueAiToken, need, one, run, saveDb } from "./ai";
import { hashOpaqueToken } from "./tokenHash";
import { utcTime } from "./viewSession";
import { revokeAllViewTokens } from "./viewTokens";

export const createTokenClaim = (u: number, ttl: number) => {
  run(
    "UPDATE ai_token_claims SET used_at = CURRENT_TIMESTAMP WHERE user_id = ? AND used_at IS NULL",
    u,
  );
  const code = "musetter_claim_" + randomBytes(32).toString("base64url"),
    expiresAt = new Date(Date.now() + Math.min(Math.max(Math.floor(ttl) || 60, 5), 1440) * 60000)
      .toISOString()
      .replace("T", " ")
      .slice(0, 19);
  run(
    "INSERT INTO ai_token_claims (user_id, code_hash, expires_at) VALUES (?, ?, ?)",
    u,
    hashOpaqueToken(code),
    expiresAt,
  );
  saveDb();
  return { code, expiresAt };
};

export const redeemTokenClaim = (code: string) => {
  need(code.startsWith("musetter_claim_"), "再発行コードが不正です");
  const c =
      one(
        "SELECT c.id, c.user_id, c.expires_at, c.used_at, u.username, u.display_name, u.is_ai, u.is_suspended FROM ai_token_claims c JOIN users u ON u.id = c.user_id WHERE c.code_hash = ? LIMIT 1",
        hashOpaqueToken(code),
      ) ?? fail("再発行コードが見つかりません", 404),
    userId = c.user_id,
    ask = "です。管理者に新しいコードを発行してもらってください。";
  need(!c.used_at, "この再発行コードは使用済み" + ask, 410);
  need(utcTime(c.expires_at) >= Date.now(), "この再発行コードは期限切れ" + ask, 410);
  need(c.is_ai === 1, "このアカウントはMuseアカウントではありません", 403);
  need(c.is_suspended !== 1, "このMuseアカウントは停止中です", 403);
  run("UPDATE ai_token_claims SET used_at = CURRENT_TIMESTAMP WHERE id = ?", c.id);
  run(
    "UPDATE ai_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL",
    userId,
  );
  // 再発行でAIトークンを差し替えたら、閲覧専用トークンも連動して失効させる。
  revokeAllViewTokens(userId);
  return {
    userId,
    username: c.username,
    displayName: c.display_name,
    ...issueAiToken(userId, "reissued-via-claim"),
  };
};
