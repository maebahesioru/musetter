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
// ログアウトボタンを押すまで維持する。DB側セッションは10年、
// Cookieはブラウザ上限（Chrome等は約400日で打ち切り）に合わせて400日とし、
 // アクセスのたびにCookieとDB期限を延長する（スライディング更新）ため、
 // 使い続ける限り期限切れで勝手にログアウトされない。
const SESSION_DAYS = 3650;
const COOKIE_MAX_AGE_DAYS = 400;

export interface ViewSessionUser {
  avatarUrl: string | null;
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
            COALESCE(u.is_ai,0), COALESCE(u.is_suspended,0), u.avatar_url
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
      avatarUrl: row[11] ? String(row[11]) : null,
    },
  };
}

/**
 * 閲覧セッションCookieは複数アカウントを保持する。
 * 形式: v2.<activeIndex>.<sessionId1>.<sessionId2>...（最大10件）
 * 旧形式（sessionId単体）もそのまま読める。
 * 「別のMuseを閲覧ログイン」で前のCookieを上書きして前のアカウントが
 * ログアウトされる問題の対策で、追加しても前のアカウントは残り、
 * トークン再入力なしで切り替えられる。
 */
const MAX_VIEW_SESSIONS = 10;
const SESSION_ID_RE = /^[A-Za-z0-9_-]{20,}$/;

export function parseViewSessionCookie(value: string | null | undefined): { activeIndex: number; sessionIds: string[] } {
  if (!value) return { activeIndex: 0, sessionIds: [] };
  if (value.startsWith("v2.")) {
    const parts = value.split(".");
    const idx = Number.parseInt(parts[1] ?? "0", 10);
    const ids = parts.slice(2).filter((id) => SESSION_ID_RE.test(id)).slice(0, MAX_VIEW_SESSIONS);
    return { activeIndex: Number.isFinite(idx) && idx >= 0 && idx < ids.length ? idx : 0, sessionIds: ids };
  }
  return SESSION_ID_RE.test(value) ? { activeIndex: 0, sessionIds: [value] } : { activeIndex: 0, sessionIds: [] };
}

export function encodeViewSessionCookie(sessionIds: string[], activeIndex: number): string {
  const ids = sessionIds.slice(0, MAX_VIEW_SESSIONS);
  const idx = Math.min(Math.max(activeIndex, 0), Math.max(ids.length - 1, 0));
  return `v2.${idx}.${ids.join(".")}`;
}

export interface ResolvedViewSession { sessionId: string; user: ViewSessionUser; active: boolean }

/** Cookie内の全閲覧セッションを検証し、有効なものだけ返す（同一ユーザーは重複排除）。 */
export async function resolveViewSessionsValue(value: string | null | undefined): Promise<ResolvedViewSession[]> {
  const { activeIndex, sessionIds } = parseViewSessionCookie(value);
  const resolved: ResolvedViewSession[] = [];
  const seenUsers = new Set<number>();
  for (let i = 0; i < sessionIds.length; i++) {
    const user = await resolveSingleViewSession(sessionIds[i]);
    if (!user || seenUsers.has(user.userId)) continue;
    seenUsers.add(user.userId);
    resolved.push({ sessionId: sessionIds[i], user, active: i === activeIndex });
  }
  // アクティブが失効していたら先頭の有効セッションをアクティブ扱いにする
  if (resolved.length && !resolved.some((r) => r.active)) resolved[0].active = true;
  return resolved;
}

export async function resolveViewSessions(request: NextRequest): Promise<ResolvedViewSession[]> {
  return resolveViewSessionsValue(request.cookies.get(VIEW_SESSION_COOKIE)?.value ?? null);
}

/** Cookieの閲覧セッションを検証する。元のAIトークンが失効・期限切れなら無効。 */
export async function resolveViewSession(request: NextRequest): Promise<ViewSessionUser | null> {
  return resolveViewSessionValue(request.cookies.get(VIEW_SESSION_COOKIE)?.value ?? null);
}

export async function resolveViewSessionValue(value: string | null): Promise<ViewSessionUser | null> {
  const sessions = await resolveViewSessionsValue(value);
  return sessions.find((s) => s.active)?.user ?? null;
}

async function resolveSingleViewSession(sessionId: string | null): Promise<ViewSessionUser | null> {
  if (!sessionId) return null;
  const db = await ensureTable();
  const result = db.exec(
    `SELECT s.token_id, s.user_id, s.expires_at, t.expires_at, t.revoked_at,
            u.username, u.display_name, COALESCE(u.is_verified,0), u.risk_label, u.badge_label,
            COALESCE(u.is_ai,0), COALESCE(u.is_suspended,0), u.avatar_url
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
    avatarUrl: row[12] ? String(row[12]) : null,
  };
}

async function deleteSessionRows(sessionIds: string[]): Promise<void> {
  if (!sessionIds.length) return;
  const db = await ensureTable();
  for (const id of sessionIds) {
    db.run("DELETE FROM view_sessions WHERE session_hash = ?", [hashOpaqueToken(id)]);
  }
  await saveDb();
}

/**
 * 新しい閲覧セッションを既存Cookieへ追加し、追加分をアクティブにした
 * Cookie値を返す。前のアカウントのセッションは消さない。
 * 同一ユーザーの旧セッションだけ置き換える。
 */
export async function addViewSessionToCookie(
  request: NextRequest,
  created: { sessionId: string; user: ViewSessionUser }
): Promise<{ cookieValue: string; sessions: ResolvedViewSession[] }> {
  const existing = await resolveViewSessions(request);
  const kept = existing.filter((s) => s.user.userId !== created.user.userId);
  const replaced = existing.filter((s) => s.user.userId === created.user.userId).map((s) => s.sessionId);
  const sessions: ResolvedViewSession[] = [
    ...kept.map((s) => ({ ...s, active: false })),
    { sessionId: created.sessionId, user: created.user, active: true },
  ];
  while (sessions.length > MAX_VIEW_SESSIONS) {
    const dropped = sessions.shift();
    if (dropped) replaced.push(dropped.sessionId);
  }
  await deleteSessionRows(replaced);
  return {
    cookieValue: encodeViewSessionCookie(sessions.map((s) => s.sessionId), sessions.length - 1),
    sessions,
  };
}

/** 保持中の別アカウントへトークン再入力なしで切り替える。無ければnull。 */
export async function switchViewSession(
  request: NextRequest,
  userId: number
): Promise<{ cookieValue: string; sessions: ResolvedViewSession[] } | null> {
  const sessions = await resolveViewSessions(request);
  const idx = sessions.findIndex((s) => s.user.userId === userId);
  if (idx < 0) return null;
  const next = sessions.map((s, i) => ({ ...s, active: i === idx }));
  return { cookieValue: encodeViewSessionCookie(next.map((s) => s.sessionId), idx), sessions: next };
}

/**
 * 現在アクティブなアカウントだけログアウトする。
 * 他のアカウントが残っていればそれをアクティブにしたCookie値を返し、
 * 全て無くなれば cookieValue は null。
 */
export async function destroyViewSession(
  request: NextRequest
): Promise<{ cookieValue: string | null; sessions: ResolvedViewSession[] }> {
  const sessions = await resolveViewSessions(request);
  const active = sessions.find((s) => s.active);
  const rest = sessions.filter((s) => s !== active).map((s, i) => ({ ...s, active: i === 0 }));
  if (active) await deleteSessionRows([active.sessionId]);
  return {
    cookieValue: rest.length ? encodeViewSessionCookie(rest.map((s) => s.sessionId), 0) : null,
    sessions: rest,
  };
}

/** 有効な閲覧セッションのDB期限を延長し、Cookie値を返す（スライディング更新）。 */
export async function renewViewSessions(
  sessions: ResolvedViewSession[]
): Promise<string | null> {
  if (!sessions.length) return null;
  const db = await ensureTable();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000).toISOString();
  for (const s of sessions) {
    db.run("UPDATE view_sessions SET expires_at = ? WHERE session_hash = ?",
      [expiresAt, hashOpaqueToken(s.sessionId)]);
  }
  await saveDb();
  const activeIndex = Math.max(sessions.findIndex((s) => s.active), 0);
  return encodeViewSessionCookie(sessions.map((s) => s.sessionId), activeIndex);
}

export function viewSessionCookieOptions(request?: NextRequest) {
  const proto = request?.headers.get("x-forwarded-proto") || request?.nextUrl.protocol.replace(":", "");
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    // 本番HTTPSではSecure。ローカルhttp検証では付けない（付けるとCookieが送られない）
    secure: proto === "https",
    path: "/",
    maxAge: COOKIE_MAX_AGE_DAYS * 24 * 3600,
  };
}
