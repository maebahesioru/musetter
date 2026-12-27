import { randomBytes } from "node:crypto";

import type { NextRequest } from "next/server";

import { one, run, saveDb, type Row } from "./db";
import { hashOpaqueToken } from "./tokenHash";

export const VIEW_SESSION_COOKIE = "musetter_view";
const DAY = 24 * 3600 * 1000;

export const utcTime = (v: unknown) =>
  new Date(String(v).replace(" ", "T") + (String(v).includes("T") ? "" : "Z")).getTime();
const expired = (v: unknown) => !!v && !(utcTime(v) >= Date.now());
const COLUMNS =
  "SELECT t.id tokenId, t.user_id userId, u.username, u.display_name displayName, u.is_verified isVerified, NULLIF(u.risk_label, '') riskLabel, NULLIF(u.badge_label, '') badgeLabel, NULLIF(u.avatar_url, '') avatarUrl, t.expires_at, t.revoked_at, u.is_ai, u.is_suspended";

export const tokenRow = (token: string) =>
  one(
    `${COLUMNS} FROM ai_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? LIMIT 1`,
    hashOpaqueToken(token),
  );
const aiTokenRowById = (id: number) =>
  one(`${COLUMNS} FROM ai_tokens t JOIN users u ON u.id = t.user_id WHERE t.id = ? LIMIT 1`, id);
// 閲覧専用トークン（view_tokens）も同じ列形で引く。tokenError / tokenUser をそのまま流用するため、
// tokenId には view_tokens.id が入る（ai_tokens.id とは別空間。セッション側の kind で区別する）。
const viewTokenRow = (token: string) =>
  one(
    `${COLUMNS} FROM view_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? LIMIT 1`,
    hashOpaqueToken(token),
  );
const viewTokenRowById = (id: number) =>
  one(`${COLUMNS} FROM view_tokens t JOIN users u ON u.id = t.user_id WHERE t.id = ? LIMIT 1`, id);
export const tokenUser = ({
  tokenId,
  userId,
  username,
  displayName,
  isVerified,
  riskLabel,
  badgeLabel,
  avatarUrl,
}: Row): Row => ({
  tokenId,
  userId,
  username,
  displayName,
  isVerified: isVerified === 1,
  riskLabel,
  badgeLabel,
  avatarUrl,
});
export const tokenError = (t?: Row): [string, number, string] | undefined =>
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

const ensureTable = () => {
  run(`CREATE TABLE IF NOT EXISTS view_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_hash TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    token_id INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'ai',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL
  )`);
  // 既存テーブルには kind 列が無いので足す（'ai' = ai_tokens 由来、'view' = view_tokens 由来）。
  try {
    run("ALTER TABLE view_sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'ai'");
  } catch {}
};
const farFuture = () => new Date(Date.now() + 3650 * DAY).toISOString();

export const createViewSession = (token: string) => {
  ensureTable();
  // 閲覧専用トークン（musetter_view_）が本命。AIトークン（musetter_ai_）も移行期間中は受け付ける
  // （既存の閲覧者を締め出さないため。AIトークンは全権限なので、閲覧トークンへの移行を推奨）。
  const isView = token.startsWith("musetter_view_");
  if (!isView && !token.startsWith("musetter_ai_")) return null;
  const row = isView ? viewTokenRow(token) : tokenRow(token);
  if (!row || tokenError(row)) return null;
  if (isView) {
    try {
      run("UPDATE view_tokens SET last_used_at = CURRENT_TIMESTAMP WHERE id = ?", row.tokenId);
    } catch {}
  }
  const sessionId = randomBytes(32).toString("base64url");
  run(
    "INSERT INTO view_sessions (session_hash, user_id, token_id, kind, expires_at) VALUES (?, ?, ?, ?, ?)",
    hashOpaqueToken(sessionId),
    row.userId,
    row.tokenId,
    isView ? "view" : "ai",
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
  const resolved: Row[] = [];
  for (const [i, sessionId] of valid.entries()) {
    ensureTable();
    const s = one(
      "SELECT token_id tokenId, kind, expires_at session_expires_at FROM view_sessions WHERE session_hash = ? LIMIT 1",
      hashOpaqueToken(sessionId),
    );
    if (!s || expired(s.session_expires_at)) continue;
    // セッションの由来（kind）に応じて、失効・期限・停止を元の資格情報で判定する。
    // AIトークンのローテーション／緊急失効や閲覧トークンの失効が、セッションにも連動する。
    const row = s.kind === "view" ? viewTokenRowById(s.tokenId) : aiTokenRowById(s.tokenId);
    if (!row || tokenError(row) || resolved.some((r) => r.user.userId === row.userId)) continue;
    resolved.push({ sessionId, user: tokenUser(row), active: i === active });
  }
  if (resolved.length && !resolved.some((r) => r.active)) resolved[0].active = true;
  return resolved;
};
export const resolveViewSessions = (request: NextRequest) =>
  resolveViewSessionsValue(request.cookies.get(VIEW_SESSION_COOKIE)?.value);
export const resolveViewSessionValue = (value?: string | null): Row | null =>
  resolveViewSessionsValue(value).find((s) => s.active)?.user ?? null;
export const resolveViewSession = (request: NextRequest) =>
  resolveViewSessionValue(request.cookies.get(VIEW_SESSION_COOKIE)?.value);

const deleteSessions = (sessions: Row[]) => {
  if (!sessions.length) return;
  ensureTable();
  for (const s of sessions)
    run("DELETE FROM view_sessions WHERE session_hash = ?", hashOpaqueToken(s.sessionId));
  saveDb();
};
export const addViewSession = (request: NextRequest, created: Row) => {
  const existing = resolveViewSessions(request),
    same = (s: Row) => s.user.userId === created.user.userId;
  const sessions: Row[] = [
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
export const renewViewSessions = (sessions: Row[]) => {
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
export const viewSessionCookie = (request: NextRequest, sessions: Row[]) => ({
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
