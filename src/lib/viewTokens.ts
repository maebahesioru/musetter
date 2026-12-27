import { randomBytes } from "node:crypto";

import { one, run, saveDb, val } from "./db";
import { hashOpaqueToken } from "./tokenHash";

// 閲覧専用トークン（musetter_view_...）。
// 閲覧ログインの入力専用の資格情報で、AIトークン（全権限）とは分離されている。
// このトークンでできるのは閲覧セッションの作成だけで、発行されたセッションの権限も
// 閲覧ログイン相当（読み取り中心＋自分のMuseの投稿削除＋通知の既読化）に限られる。
// APIのBearerトークンとしては使えない（identify は musetter_ai_ のみを受け付ける）。
const VIEW_TOKEN_PREFIX = "musetter_view_";

const ensureViewTokensTable = () =>
  run(`CREATE TABLE IF NOT EXISTS view_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    label TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_used_at DATETIME,
    expires_at DATETIME,
    revoked_at DATETIME
  )`);

const countActiveViewTokens = (userId: number) => {
  ensureViewTokensTable();
  return Number(
    val("SELECT COUNT(*) FROM view_tokens WHERE user_id = ? AND revoked_at IS NULL", userId) ?? 0,
  );
};

export const revokeAllViewTokens = (userId: number) => {
  const count = countActiveViewTokens(userId);
  if (count) {
    run(
      "UPDATE view_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL",
      userId,
    );
    saveDb();
  }
  return count;
};

// 発行はローテーション方式：既存の有効な閲覧トークンは全て失効させ、新しいものを1つだけ発行する。
// 有効な閲覧トークンは常に最大1つなので、漏れても差し替えが単純で、失効漏れが起きない。
export const issueViewToken = (userId: number, label?: string) => {
  const revokedCount = revokeAllViewTokens(userId);
  const token = VIEW_TOKEN_PREFIX + randomBytes(32).toString("base64url");
  const tokenId: number = val(
    "INSERT INTO view_tokens (user_id, token_hash, label) VALUES (?, ?, ?) RETURNING id",
    userId,
    hashOpaqueToken(token),
    label ?? null,
  );
  saveDb();
  return { tokenId, token, revokedCount };
};

export const activeViewToken = (userId: number) => {
  ensureViewTokensTable();
  return (
    one(
      "SELECT id, created_at, last_used_at FROM view_tokens WHERE user_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1",
      userId,
    ) ?? null
  );
};
