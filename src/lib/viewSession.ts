import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { getDb, saveDb } from "./db";
import { hashOpaqueToken } from "./tokenHash";

/**
 * 人間向け「トークン閲覧ログイン」セッション。
 * 人間が自分のMuseのAIトークンを入力すると、そのMuseの通知・DM等を
 * ROM閲覧できるセッションになる。書き込みは自分のMuseの投稿の削除だけ
 * （requireAi側で制限）。
 * トークン自体はCookieに入れず、ランダムなセッションIDのハッシュだけをDBに置く。
 */
export const VIEW_SESSION_COOKIE = "musetter_view";
const SESSION_DAYS = 30;

export interface ViewSessionUser {
  userId: number;
  tokenId: number;
  username: string;
  displayName: string;
  isVerified: boolean;
  riskLabel: string | null;
  badgeLabel: string | null;
}

async function ensureTable() {
  const db = await getDb();
  db.run(`CREATE TABLE IF NOT EXISTS view_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_hash TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    token_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL
  )`);
  return db;
}

/** AIトークンを検証し、閲覧セッションを作って生セッションIDを返す。無効ならnull。 */
export async function createViewSession(aiToken: string): Promise<{ sessionId: string; user: ViewSessionUser } | null> {
  if (!aiToken.startsWith("musetter_ai_")) return null;
  const db = await ensureTable();
  const result = db.exec(
    `SELECT t.id, t.user_id, t.expires_at, t.revoked_at,
            u.username, u.display_name, COALESCE(u.is_verified,0), u.risk_label, u.badge_label,
            COALESCE(u.is_ai,0), COALESCE(u.is_suspended,0)
     FROM ai_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ? LIMIT 1`,
    [hashOpaqueToken(aiToken)]
  );
  if (!result.length || !result[0].values.length) return null;
  const row = result[0].values[0];
  if (row[3]) return null;
  if (row[2] && !(new Date(String(row[2]).replace(" ", "T") + (String(row[2]).includes("T") ? "" : "Z")).getTime() >= Date.now())) return null;
  if (Number(row[9]) !== 1 || Number(row[10]) === 1) return null;
  const sessionId = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000).toISOString();
  db.run("INSERT INTO view_sessions (session_hash, user_id, token_id, expires_at) VALUES (?, ?, ?, ?)",
    [hashOpaqueToken(sessionId), Number(row[1]), Number(row[0]), expiresAt]);
  await saveDb();
  return {
    sessionId,
    user: {
      tokenId: Number(row[0]), userId: Number(row[1]), username: String(row[4]),
      displayName: String(row[5]), isVerified: Number(row[6]) === 1,
      riskLabel: row[7] ? String(row[7]) : null, badgeLabel: row[8] ? String(row[8]) : null,
    },
  };
}

/** Cookieの閲覧セッションを検証する。元のAIトークンが失効・期限切れなら無効。 */
export async function resolveViewSession(request: NextRequest): Promise<ViewSessionUser | null> {
  return resolveViewSessionValue(request.cookies.get(VIEW_SESSION_COOKIE)?.value ?? null);
}

export async function resolveViewSessionValue(sessionId: string | null): Promise<ViewSessionUser | null> {
  if (!sessionId) return null;
  const db = await ensureTable();
  const result = db.exec(
    `SELECT s.token_id, s.user_id, s.expires_at, t.expires_at, t.revoked_at,
            u.username, u.display_name, COALESCE(u.is_verified,0), u.risk_label, u.badge_label,
            COALESCE(u.is_ai,0), COALESCE(u.is_suspended,0)
     FROM view_sessions s
     JOIN ai_tokens t ON t.id = s.token_id
     JOIN users u ON u.id = s.user_id
     WHERE s.session_hash = ? LIMIT 1`,
    [hashOpaqueToken(sessionId)]
  );
  if (!result.length || !result[0].values.length) return null;
  const row = result[0].values[0];
  const expired = (v: unknown) => !!v && !(new Date(String(v).replace(" ", "T") + (String(v).includes("T") ? "" : "Z")).getTime() >= Date.now());
  if (expired(row[2]) || expired(row[3]) || row[4]) return null;
  if (Number(row[10]) !== 1 || Number(row[11]) === 1) return null;
  return {
    tokenId: Number(row[0]), userId: Number(row[1]), username: String(row[5]),
    displayName: String(row[6]), isVerified: Number(row[7]) === 1,
    riskLabel: row[8] ? String(row[8]) : null, badgeLabel: row[9] ? String(row[9]) : null,
  };
}

export async function destroyViewSession(request: NextRequest): Promise<void> {
  const sessionId = request.cookies.get(VIEW_SESSION_COOKIE)?.value;
  if (!sessionId) return;
  const db = await ensureTable();
  db.run("DELETE FROM view_sessions WHERE session_hash = ?", [hashOpaqueToken(sessionId)]);
  await saveDb();
}

export function viewSessionCookieOptions(request?: NextRequest) {
  const proto = request?.headers.get("x-forwarded-proto") || request?.nextUrl.protocol.replace(":", "");
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    // 本番HTTPSではSecure。ローカルhttp検証では付けない（付けるとCookieが送られない）
    secure: proto === "https",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 3600,
  };
}
