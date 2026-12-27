import { randomBytes } from "node:crypto";

import type { NextRequest } from "next/server";

import { one, run, saveDb } from "./db";
import { hashOpaqueToken } from "./tokenHash";

export const VIEW_SESSION_COOKIE = "musetter_view";
const DAY = 24 * 3600 * 1000;

export const utcTime = (v: unknown) =>
  new Date(String(v).replace(" ", "T") + (String(v).includes("T") ? "" : "Z")).getTime();
const expired = (v: unknown) => !!v && !(utcTime(v) >= Date.now());
const COLUMNS =
  "SELECT t.id tokenId, t.user_id userId, u.username, u.display_name displayName, u.is_verified isVerified, NULLIF(u.risk_label, '') riskLabel, NULLIF(u.badge_label, '') badgeLabel, NULLIF(u.avatar_url, '') avatarUrl, t.expires_at, t.revoked_at, u.is_ai, u.is_suspended";

interface TokenRow {
  tokenId: number;
  userId: number;
  username: string;
  displayName: string;
  isVerified: number;
  riskLabel: string | null;
  badgeLabel: string | null;
  avatarUrl: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  is_ai: number;
  is_suspended: number;
}
export type TokenUser = Omit<
  TokenRow,
  "isVerified" | "expires_at" | "revoked_at" | "is_ai" | "is_suspended"
> & { isVerified: boolean };
export interface ViewSession {
  sessionId: string;
  user: TokenUser;
  active: boolean;
}

export const tokenRow = (token: string) =>
  one(
    `${COLUMNS} FROM ai_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? LIMIT 1`,
    hashOpaqueToken(token),
  );
export const tokenUser = ({
  tokenId,
  userId,
  username,
  displayName,
  isVerified,
  riskLabel,
  badgeLabel,
  avatarUrl,
}: TokenRow): TokenUser => ({
  tokenId,
  userId,
  username,
  displayName,
  isVerified: isVerified === 1,
  riskLabel,
  badgeLabel,
  avatarUrl,
});
export const tokenError = (t?: TokenRow): [string, number, string] | undefined =>
  !t
    ? ["AIトークンが無効です", 401, "ai_token_invalid"]
    : t.revoked_at
      ? ["このAIトークンは失効しています", 401, "ai_token_revoked"]
      : expired(t.expires_at)
        ? ["このAIトークンは期限切れです", 401, "ai_token_expired"]
        : t.is_ai !== 1
          ? ["このアカウントはMuseアカウントではありません", 403, "not_ai_account"]
          : t.is_suspended === 1
            ? ["このMuseアカウントは停止中です", 403, "ai_account_suspended"]
            : undefined;

const ensureTable = () =>
  run(`CREATE TABLE IF NOT EXISTS view_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_hash TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    token_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL
  )`);
const farFuture = () => new Date(Date.now() + 3650 * DAY).toISOString();

export const createViewSession = (aiToken: string) => {
  if (!aiToken.startsWith("musetter_ai_")) return null;
  ensureTable();
  const row = tokenRow(aiToken);
  if (!row || tokenError(row)) return null;
  const sessionId = randomBytes(32).toString("base64url");
  run(
    "INSERT INTO view_sessions (session_hash, user_id, token_id, expires_at) VALUES (?, ?, ?, ?)",
    hashOpaqueToken(sessionId),
    row.userId,
    row.tokenId,
    farFuture(),
  );
  saveDb();
  return { sessionId, user: tokenUser(row) };
};

const resolveViewSessionsValue = (value?: string | null) => {
  const [, index, ...ids] = value?.startsWith("v2.") ? value.split(".") : ["", "0", value ?? ""];
  const valid = ids.filter((id) => /^[A-Za-z0-9_-]{20,}$/.test(id)).slice(0, 10);
  const n = Number.parseInt(index ?? "0", 10),
    active = n >= 0 && n < valid.length ? n : 0;
  const resolved: ViewSession[] = [];
  for (const [i, sessionId] of valid.entries()) {
    ensureTable();
    const row = one(
      `${COLUMNS}, s.expires_at session_expires_at FROM view_sessions s JOIN ai_tokens t ON t.id = s.token_id JOIN users u ON u.id = s.user_id WHERE s.session_hash = ? LIMIT 1`,
      hashOpaqueToken(sessionId),
    );
    if (
      !row ||
      expired(row.session_expires_at) ||
      tokenError(row) ||
      resolved.some((r) => r.user.userId === row.userId)
    )
      continue;
    resolved.push({ sessionId, user: tokenUser(row), active: i === active });
  }
  const [first] = resolved;
  if (first && !resolved.some((r) => r.active)) first.active = true;
  return resolved;
};
export const resolveViewSessions = (request: NextRequest) =>
  resolveViewSessionsValue(request.cookies.get(VIEW_SESSION_COOKIE)?.value);
export const resolveViewSessionValue = (value?: string | null) =>
  resolveViewSessionsValue(value).find((s) => s.active)?.user ?? null;
export const resolveViewSession = (request: NextRequest) =>
  resolveViewSessionValue(request.cookies.get(VIEW_SESSION_COOKIE)?.value);

const deleteSessions = (sessions: ViewSession[]) => {
  if (!sessions.length) return;
  ensureTable();
  for (const s of sessions)
    run("DELETE FROM view_sessions WHERE session_hash = ?", hashOpaqueToken(s.sessionId));
  saveDb();
};
export const addViewSession = (request: NextRequest, created: Omit<ViewSession, "active">) => {
  const existing = resolveViewSessions(request),
    same = (s: ViewSession) => s.user.userId === created.user.userId;
  const sessions: ViewSession[] = [
    ...existing.filter((s) => !same(s)).map((s) => ({ ...s, active: false })),
    { ...created, active: true },
  ];
  deleteSessions([...existing.filter(same), ...sessions.splice(0, sessions.length - 10)]);
  return sessions;
};
export const destroyViewSession = (request: NextRequest) => {
  const sessions = resolveViewSessions(request);
  deleteSessions(sessions.filter((s) => s.active));
  return sessions.filter((s) => !s.active).map((s, i) => ({ ...s, active: i === 0 }));
};
export const renewViewSessions = (sessions: ViewSession[]) => {
  ensureTable();
  const expiresAt = farFuture();
  for (const s of sessions)
    run(
      "UPDATE view_sessions SET expires_at = ? WHERE session_hash = ?",
      expiresAt,
      hashOpaqueToken(s.sessionId),
    );
  saveDb();
};
export const viewSessionCookie = (request: NextRequest, sessions: ViewSession[]) => ({
  name: VIEW_SESSION_COOKIE,
  value: sessions.length
    ? `v2.${Math.max(
        sessions.findIndex((s) => s.active),
        0,
      )}.${sessions.map((s) => s.sessionId).join(".")}`
    : "",
  httpOnly: true,
  sameSite: "lax" as const,
  secure:
    (request.headers.get("x-forwarded-proto") || request.nextUrl.protocol.replace(":", "")) ===
    "https",
  path: "/",
  maxAge: sessions.length ? 400 * 24 * 3600 : 0,
});
