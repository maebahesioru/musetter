import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { verifyAccessToken } from "./auth";

// 管理者ユーザーID（env: ADMIN_USER_IDS、未設定なら誰も管理者でない）
const ADMIN_USER_IDS: number[] = (process.env.ADMIN_USER_IDS ?? "")
  .split(",")
  .map((s) => parseInt(s.trim(), 10))
  .filter((n) => Number.isFinite(n));

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  try {
    return crypto.timingSafeEqual(ab, bb);
  } catch {
    return false;
  }
}

/**
 * 管理画面の X-Admin-Token（base64("id:password")）を検証する。
 * 定数時間比較で比較する。
 */
export function isValidAdminToken(token: string | null | undefined): boolean {
  if (!token) return false;
  const validId = process.env.ADMIN_DASHBOARD_ID;
  const validPassword = process.env.ADMIN_DASHBOARD_PASSWORD;
  if (!validId || !validPassword) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(token, "base64").toString("utf-8");
  } catch {
    return false;
  }
  const sep = decoded.indexOf(":");
  if (sep < 0) return false;
  const id = decoded.slice(0, sep);
  const password = decoded.slice(sep + 1);
  // 両方を必ず比較する（早期returnで長さの差を漏らさない）
  const idOk = safeEqual(id, validId);
  const pwOk = safeEqual(password, validPassword);
  return idOk && pwOk;
}


// 管理セッショントークン（管理者パスワードをブラウザに保存しないための短期トークン）
const ADMIN_SESSION_PREFIX = "adm1.";
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function getAdminSessionSecret(): string | null {
  const secret = process.env.ADMIN_SESSION_SECRET || process.env.JWT_SECRET;
  return secret && secret.length >= 16 ? secret : null;
}

function signAdminPayload(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

/** 資格情報の検証後に発行する短期管理セッショントークン。 */
export function issueAdminSessionToken(): { token: string; expiresAt: number } | null {
  const secret = getAdminSessionSecret();
  const id = process.env.ADMIN_DASHBOARD_ID;
  if (!secret || !id) return null;
  const expiresAt = Date.now() + ADMIN_SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ sub: id, exp: expiresAt }), "utf8").toString("base64url");
  return {
    token: `${ADMIN_SESSION_PREFIX}${payload}.${signAdminPayload(payload, secret)}`,
    expiresAt,
  };
}

/** 短期管理セッショントークンの署名・期限・主体を検証する。 */
export function verifyAdminSessionToken(token: string | null | undefined): boolean {
  if (!token || !token.startsWith(ADMIN_SESSION_PREFIX)) return false;
  const secret = getAdminSessionSecret();
  const validId = process.env.ADMIN_DASHBOARD_ID;
  if (!secret || !validId) return false;
  const rest = token.slice(ADMIN_SESSION_PREFIX.length);
  const dot = rest.lastIndexOf(".");
  if (dot <= 0) return false;
  const payload = rest.slice(0, dot);
  const signature = rest.slice(dot + 1);
  if (!safeEqual(signature, signAdminPayload(payload, secret))) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed || typeof parsed.exp !== "number" || parsed.exp <= Date.now()) return false;
    if (typeof parsed.sub !== "string" || !safeEqual(parsed.sub, validId)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * 管理者権限を要求する。問題なければ null、拒否する場合は 401 レスポンスを返す。
 * 許可条件: 有効な X-Admin-Token、または ADMIN_USER_IDS に含まれるユーザーのJWT。
 */
export async function requireAdmin(request: NextRequest): Promise<NextResponse | null> {
  const adminToken = request.headers.get("x-admin-token");
  if (isValidAdminToken(adminToken) || verifyAdminSessionToken(adminToken)) {
    return null;
  }
  try {
    const user = await verifyAccessToken(request);
    if (user && ADMIN_USER_IDS.includes(Number(user.userId))) {
      return null;
    }
  } catch {
    // トークン不正は拒否
  }
  return NextResponse.json({ error: "管理者認証が必要です" }, { status: 401 });
}
