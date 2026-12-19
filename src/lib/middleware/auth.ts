import { NextRequest, NextResponse } from "next/server";
import { verifyToken, TokenPayload } from "@/lib/jwt";
import { getSessionByToken, getSessionById, updateSessionLastUsed } from "@/lib/session";
import { parseDbDate } from "@/lib/utils/date";
import { isIP } from "net";

export interface AuthenticatedRequest extends NextRequest {
  user?: TokenPayload;
}

// 信頼できるプロキシのリスト（本番環境で設定）
const TRUSTED_PROXIES = new Set(
  (process.env.TRUSTED_PROXIES || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
);

function headerIps(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((part) => part.trim().toLowerCase().replace(/^::ffff:/, ""))
    .filter((ip) => ip.length > 0 && ip !== "unknown" && isIP(ip) !== 0);
}

// 安全なIPアドレス取得（プロキシ偽装対策）
// cf-connecting-ip と x-real-ip の無条件信頼は、TRUSTED_PROXIES が宣言された
// 環境（信頼プロキシ配下でのみ到達できる）でのみ行う。未宣言環境では origin を
// 直に叩ける者がこれらのヘッダを偽装し、IP ベースのレート制限と閲覧数の
// 重複排除を回避できてしまうため。
export function getClientIp(request: NextRequest): string {
  const realIp = headerIps(request.headers.get("x-real-ip"))[0] ?? null;
  const forwardedFor = headerIps(request.headers.get("x-forwarded-for"));

  // 信頼できるプロキシが設定されている場合、XFF を右端から走査する。
  // 右端が信頼プロキシのときだけ XFF 全体を信頼し、信頼ホップを読み飛ばして
  // 最初に現れる非信頼ホップをクライアントIPとして採用する。
  // 右端が信頼プロキシでなければ、XFF は偽装可能とみなして使わない。
  if (TRUSTED_PROXIES.size > 0) {
    // プロキシ配下でのみ到達できる環境では Cloudflare ヘッダを最優先で信じる
    const cfConnectingIp = headerIps(request.headers.get("cf-connecting-ip"))[0];
    if (cfConnectingIp) return cfConnectingIp;

    const lastHop = forwardedFor[forwardedFor.length - 1];
    if (lastHop && TRUSTED_PROXIES.has(lastHop)) {
      for (let i = forwardedFor.length - 1; i >= 0; i--) {
        const ip = forwardedFor[i];
        if (!TRUSTED_PROXIES.has(ip)) return ip;
      }
    }
    // XFF の右端が信頼プロキシでない場合、x-real-ip は直前プロキシから見た
    // アドレス（共有され得る）でありクライアントIPではないため採用しない。
    // ただし XFF が単一要素の場合は、直前ホップが唯一の情報源として残る。
    if (forwardedFor.length === 1) return forwardedFor[0];
    return "unknown";
  } else if (
    forwardedFor.length > 1 &&
    realIp &&
    forwardedFor[forwardedFor.length - 1] === realIp
  ) {
    // TRUSTED_PROXIES 未設定時の後方互換。Traefik が付けた末尾と x-real-ip が
    // 一致する場合だけ、その1つ手前を実クライアントとして扱う。
    return forwardedFor[forwardedFor.length - 2];
  }

  // TRUSTED_PROXIES 未設定時は x-real-ip を無条件信頼しない（偽装可能）。
  // 末尾一致の後方互換分岐（上）と単一 XFF のみを採用する。
  if (forwardedFor.length === 1) return forwardedFor[0];
  return "unknown";
}

// 停止（BAN）されたユーザーかどうか。DB 障害時は「停止していない」として扱う（可用性優先）。
export async function isUserSuspended(userId: number): Promise<boolean> {
  try {
    const { getDb } = await import("@/lib/db");
    const db = await getDb();
    const result = db.exec("SELECT is_suspended FROM users WHERE id = ?", [userId]);
    if (!result.length || !result[0].values.length) return false;
    return Number(result[0].values[0][0]) === 1;
  } catch (error) {
    console.error("Suspension check failed:", error);
    return false;
  }
}
async function validateAccessPayload(payload: TokenPayload): Promise<TokenPayload | null> {
  // ログアウト（セッション削除）後に残ったアクセストークンは失効させる
  const sessionId = Number(payload.sid);
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) return null;
  const session = await getSessionById(sessionId);
  if (!session) return null;
  if (Number(session.user_id) !== Number(payload.userId)) return null;
  if (parseDbDate(session.expires_at) < new Date()) return null;
  // 停止されたアカウントのアクセストークンは無効として扱う
  if (await isUserSuspended(payload.userId)) return null;
  return payload;
}

// アクセストークン文字列を検証する（Cookie 以外の文脈からも利用）
export async function verifyAccessTokenValue(token: string | null): Promise<TokenPayload | null> {
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload || payload.type !== "access") return null;
  return validateAccessPayload(payload);
}

// アクセストークンを検証
export async function verifyAccessToken(request: NextRequest): Promise<TokenPayload | null> {
  const authHeader = request.headers.get("authorization");
  const headerToken = authHeader?.startsWith("Bearer ") ? authHeader.substring(7) : null;
  // Authorizationヘッダーを付けずに fetch している画面（ブックマーク・検索履歴など）でも
  // 認証が通るように、HttpOnly Cookie の accessToken にフォールバックする。
  // 書き込み系は requireCSRF（Cookie と X-CSRF-Token の一致）で別途守られている。
  const cookieToken = request.cookies.get("accessToken")?.value ?? null;

  for (const token of [headerToken, cookieToken]) {
    if (!token) continue;
    const payload = await verifyToken(token);
    if (payload && payload.type === "access") {
      return validateAccessPayload(payload);
    }
  }

  return null;
}

// リフレッシュトークンを検証

// 認証が必要なAPIのラッパー

// CSRFトークンを検証（強化版）
export function verifyCSRFToken(request: NextRequest): boolean {
  const csrfHeader = request.headers.get("x-csrf-token");
  const csrfCookie = request.cookies.get("csrfToken")?.value;
  
  
  if (!csrfHeader || !csrfCookie) {
    return false;
  }

  // 最小長チェック
  if (csrfHeader.length < 32 || csrfCookie.length < 32) {
    return false;
  }

  // タイミング攻撃を防ぐため、定数時間比較を使用
  if (csrfHeader.length !== csrfCookie.length) {
    return false;
  }
  
  let result = 0;
  for (let i = 0; i < csrfHeader.length; i++) {
    result |= csrfHeader.charCodeAt(i) ^ csrfCookie.charCodeAt(i);
  }
  
  
  return result === 0;
}

// CSRF検証ヘルパー（APIルートで使用）
export function requireCSRF(request: NextRequest): NextResponse | null {
  const method = request.method.toUpperCase();
  if (["POST", "PUT", "DELETE", "PATCH"].includes(method)) {
    if (!verifyCSRFToken(request)) {
      return NextResponse.json(
        { error: "CSRFトークンが無効です" },
        { status: 403 }
      );
    }
  }
  return null;
}

// 認証とCSRF検証を組み合わせたラッパー（状態変更APIに使用）

// レスポンスにセキュリティヘッダーを追加
