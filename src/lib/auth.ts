import { randomBytes } from "node:crypto";
import { isIP } from "node:net";

import { jwtVerify, SignJWT } from "jose";
import { NextRequest, NextResponse } from "next/server";

import { fail, must, need, one, run, saveDb, val, type Cols } from "./db";
import { isSuspendedUser } from "./privacy";
import { hashOpaqueToken } from "./tokenHash";
import { parseDbDate } from "./utils/date";

const secret = process.env.JWT_SECRET,
  DEFAULT = "your-super-secret-jwt-key-change-in-production";
if (process.env.NODE_ENV === "production") {
  if (!secret || secret.length < 32)
    throw new Error("JWT_SECRET must be set in production environment (min 32 characters)");
  if (secret === DEFAULT)
    throw new Error("JWT_SECRET must be changed from default value in production");
}
if (!secret || secret === DEFAULT)
  console.warn("⚠️ WARNING: Using default JWT secret. Set JWT_SECRET environment variable!");
const KEY = new TextEncoder().encode(secret || "dev-only-secret-key-not-for-production-use");
const TRUSTED = new Set(
  (process.env.TRUSTED_PROXIES || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean),
);

export const getClientIp = (r: NextRequest) => {
  const ips = (k: string) =>
      (r.headers.get(k) ?? "")
        .split(",")
        .map((p) =>
          p
            .trim()
            .toLowerCase()
            .replace(/^::ffff:/, ""),
        )
        .filter((ip) => isIP(ip)),
    fwd = ips("x-forwarded-for"),
    last = fwd.at(-1) ?? "";
  if (TRUSTED.size) {
    const ip =
      ips("cf-connecting-ip")[0] ??
      (TRUSTED.has(last) ? fwd.findLast((x) => !TRUSTED.has(x)) : undefined);
    if (ip) return ip;
  } else if (fwd.length > 1 && last === ips("x-real-ip")[0]) return fwd.at(-2) ?? "unknown";
  return fwd.length === 1 ? last : "unknown";
};

type User = { userId: number; username: string };
type Access = User & { type: "access"; sid: number };
type Refresh = User & { type: "refresh"; jti: string };
const sign = (payload: Access | Refresh, exp: string) =>
  new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(KEY);
const refresh = (userId: number, username: string) =>
  sign({ userId, username, type: "refresh", jti: crypto.randomUUID() }, "7d");
const access = (userId: number, username: string, sid: number) =>
  sign({ userId, username, type: "access", sid }, "15m");
const verify = async (token: string) => {
  try {
    return (await jwtVerify<Access | Refresh>(token, KEY)).payload;
  } catch {
    return null;
  }
};
const live = (s: Cols<"sessions">) => parseDbDate(s.expires_at) >= new Date();
const validate = (p: Access) => {
  const s = Number.isSafeInteger(p.sid)
    ? one("SELECT * FROM sessions WHERE id = ?", p.sid)
    : undefined;
  return s && live(s) && s.user_id === p.userId && !isSuspendedUser(p.userId) ? p : null;
};
export const verifyAccessToken = async (r: NextRequest) => {
  const tokens = [
      r.headers.get("authorization")?.match(/^Bearer ([^]+)$/)?.[1],
      r.cookies.get("accessToken")?.value,
    ],
    payloads = await Promise.all(
      tokens.map((token) => (token ? verify(token) : Promise.resolve(null))),
    ),
    p = payloads.find((x) => x?.type === "access");
  return p ? validate(p) : null;
};
export const verifyAccessTokenValue = async (token: string | null) => {
  const p = token ? await verify(token) : null;
  return p?.type === "access" ? validate(p) : null;
};
const in7Days = () => {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return d.toISOString();
};
export const issueSession = async (u: number, username: string, ip?: string, ua?: string) => {
  const refreshToken = await refresh(u, username),
    sid = must(
      "INSERT INTO sessions (user_id, refresh_token, ip_address, user_agent, expires_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
      u,
      hashOpaqueToken(refreshToken),
      ip || null,
      ua || null,
      in7Days(),
    );
  saveDb();
  return {
    refreshToken,
    accessToken: await access(u, username, sid),
    csrfToken: randomBytes(32).toString("hex"),
  };
};
export const rotateSession = async (sid: number, u: number, username: string, old: string) => {
  const refreshToken = await refresh(u, username);
  if (
    !val(
      "UPDATE sessions SET refresh_token = ?, last_used_at = CURRENT_TIMESTAMP, expires_at = ? WHERE id = ? AND refresh_token = ? RETURNING id",
      hashOpaqueToken(refreshToken),
      in7Days(),
      sid,
      hashOpaqueToken(old),
    )
  )
    return null;
  saveDb();
  return {
    refreshToken,
    accessToken: await access(u, username, sid),
    csrfToken: randomBytes(32).toString("hex"),
  };
};
export const refreshSession = async (
  r: NextRequest,
  expired?: string,
  missing = "認証が必要です",
  bad = "無効なトークンです",
) => {
  const token = r.cookies.get("refreshToken")?.value || fail(missing, 401),
    p = await verify(token);
  need(p?.type === "refresh", bad, 401);
  const session = one("SELECT * FROM sessions WHERE refresh_token = ?", hashOpaqueToken(token));
  need(!expired || (session?.user_id === p.userId && live(session)), expired ?? "", 401);
  return { ...p, token, session };
};
export const endSessions = (where: string, ...p: (string | number)[]) => {
  run("DELETE FROM sessions WHERE " + where, ...p);
  saveDb();
};
export const setAuth = (
  res: NextResponse,
  {
    refreshToken,
    csrfToken,
    accessToken,
  }: { refreshToken: string; csrfToken: string; accessToken?: string },
) => {
  for (const [name, value] of Object.entries({ refreshToken, csrfToken, accessToken }))
    if (value !== undefined)
      res.cookies.set(name, value, {
        httpOnly: name !== "csrfToken",
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: name === "accessToken" ? 900 : 604800,
        path: "/",
      });
  return res;
};
