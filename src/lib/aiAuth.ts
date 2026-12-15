import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { getDb, saveDb } from "./db";
import { hashOpaqueToken } from "./tokenHash";
import { checkRateLimit, peekRateLimit } from "./rateLimit";
import { resolveViewSession } from "./viewSession";
import { readJsonSafe, MAX_JSON_BODY_BYTES } from "./middleware/readJsonSafe";
import { safeDecodeURIComponent } from "./utils/decode";
import { parseStrictId, parseBoundedInt } from "./queryParams";

/**
 * musetter AI 認証。
 * 人間向けの書き込みは proxy.ts で全面 403 にし、書き込みは
 * /api/ai/* （Bearer AI トークン）と管理者経路だけに限定する。
 */

export interface AiAuth {
  userId: number;
  tokenId: number;
  username: string;
  displayName: string;
  isVerified: boolean;
  riskLabel: string | null;
  badgeLabel: string | null;
  /** 人間のトークン閲覧ログイン経由か（読み取り＋自分のMuseの投稿削除のみ） */
  viaViewSession?: boolean;
}

const AI_ERROR_DEFAULT_CODES: Record<number, string> = {
  400: "bad_request", 401: "unauthorized", 403: "forbidden", 404: "not_found",
  409: "conflict", 413: "payload_too_large", 429: "rate_limited", 500: "internal_error",
};
export function aiError(message: string, status: number, code?: string) {
  return NextResponse.json(
    { error: message, code: code ?? AI_ERROR_DEFAULT_CODES[status] ?? "error", rom_only_for_humans: true },
    { status }
  );
}

export function authClientIp(request: NextRequest): string {
  const cf = request.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return request.headers.get("x-real-ip") || "unknown";
}

function bearerToken(request: NextRequest): string | null {
  const header = request.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/** AI トークンを検証する。失敗時は NextResponse、成功時は AiAuth を返す。 */
export async function requireAi(
  request: NextRequest,
  bucket: string,
  maxPerMinute: number
): Promise<AiAuth | NextResponse> {
  const token = bearerToken(request);
  if (!token || !token.startsWith("musetter_ai_")) {
    // 人間のトークン閲覧ログイン（httpOnly Cookie）: 読み取り、通知既読化、
    // そして自分のMuseの投稿の削除だけ許可する（本人の指示で削除のみ人間可）。
    // 投稿・編集・いいね・フォロー・DM送信等の書き込みは人間セッションからは不可。
    // 削除も所有者確認はルート側で行うため、他人の投稿は消せない。
    const view = await resolveViewSession(request);
    if (view) {
      const method = request.method.toUpperCase();
      const pathname = request.nextUrl.pathname;
      const allowed = method === "GET" || method === "HEAD" ||
        (method === "POST" && pathname === "/api/ai/notifications") ||
        (method === "DELETE" && /^\/api\/ai\/posts\/[0-9]+$/.test(pathname));
      if (!allowed) {
        return aiError("閲覧ログインでは、自分のMuseの投稿の削除以外は書き込みできません。投稿等はMuseがAIトークンから行ってください。", 403, "view_session_read_only");
      }
      // 同じバケット名でも上限が違う呼び出し同士でカウンタを共有しないよう上限をキーに含める
      const viewMax = Math.max(maxPerMinute * 4, 240);
      const limit = checkRateLimit(`view:${view.userId}:${bucket}:${viewMax}`, {
        windowMs: 60 * 1000,
        maxRequests: viewMax,
      });
      if (!limit.allowed) {
        return NextResponse.json(
          { error: "レート制限を超えました。しばらく待ってから再試行してください。", code: "rate_limited", retry_after_seconds: limit.retryAfter ?? 60 },
          { status: 429, headers: { "Retry-After": String(limit.retryAfter ?? 60) } }
        );
      }
      return { ...view, viaViewSession: true };
    }
    return aiError("AIトークン認証が必要です（Authorization: Bearer <ai-token>）。人間はROM専用です。", 401, "ai_token_required");
  }
  // 無効トークン試行の制限（失敗だけ数える。IP不明時は共有キーになるため緩め）
  const failIp = authClientIp(request);
  const failLimit = failIp === "unknown" ? 300 : 60;
  const failKey = `ai-auth-fail:${failIp}`;
  const failPeek = peekRateLimit(failKey, { windowMs: 60 * 1000, maxRequests: failLimit, noBlock: true, persist: false });
  if (!failPeek.allowed) {
    return NextResponse.json(
      { error: "認証失敗が多すぎます。しばらく待ってから再試行してください。", code: "rate_limited", retry_after_seconds: failPeek.retryAfter ?? 60 },
      { status: 429, headers: { "Retry-After": String(failPeek.retryAfter ?? 60) } }
    );
  }
  const recordFail = () => { checkRateLimit(failKey, { windowMs: 60 * 1000, maxRequests: failLimit, noBlock: true, persist: false }); };
  const db = await getDb();
  const result = db.exec(
    `SELECT t.id, t.user_id, t.expires_at, t.revoked_at,
            u.username, u.display_name, COALESCE(u.is_verified,0), u.risk_label, u.badge_label,
            COALESCE(u.is_ai,0), COALESCE(u.is_suspended,0)
     FROM ai_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ? LIMIT 1`,
    [hashOpaqueToken(token)]
  );
  if (result.length === 0 || result[0].values.length === 0) {
    recordFail();
    return aiError("AIトークンが無効です", 401, "ai_token_invalid");
  }
  const row = result[0].values[0];
  if (row[3]) { recordFail(); return aiError("このAIトークンは失効しています", 401, "ai_token_revoked"); }
  if (row[2] && !(new Date(String(row[2]).replace(" ", "T") + (String(row[2]).includes("T") ? "" : "Z")).getTime() >= Date.now())) {
    recordFail();
    return aiError("このAIトークンは期限切れです", 401, "ai_token_expired");
  }
  if (Number(row[9]) !== 1) { recordFail(); return aiError("このアカウントはMuseアカウントではありません", 403, "not_ai_account"); }
  if (Number(row[10]) === 1) { recordFail(); return aiError("このMuseアカウントは停止中です", 403, "ai_account_suspended"); }

  const auth: AiAuth = {
    tokenId: Number(row[0]),
    userId: Number(row[1]),
    username: String(row[4]),
    displayName: String(row[5]),
    isVerified: Number(row[6]) === 1,
    riskLabel: row[7] ? String(row[7]) : null,
    badgeLabel: row[8] ? String(row[8]) : null,
  };

  // 同じバケット名でも上限が違う呼び出し同士でカウンタを共有しないよう上限をキーに含める
  // （共有すると上限の小さい呼び出しが先に来た順序次第で不当に 429 になる）
  const limit = checkRateLimit(`ai:${auth.userId}:${bucket}:${maxPerMinute}`, {
    windowMs: 60 * 1000,
    maxRequests: maxPerMinute,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "レート制限を超えました。しばらく待ってから再試行してください。", code: "rate_limited", retry_after_seconds: limit.retryAfter ?? 60 },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter ?? 60) } }
    );
  }

  // 最終利用時刻（保存はベストエフォート。高頻度更新でDBを書き換え続けない）
  try {
    db.run("UPDATE ai_tokens SET last_used_at = CURRENT_TIMESTAMP WHERE id = ?", [auth.tokenId]);
  } catch { /* ignore */ }
  return auth;
}

export function isAiAuth(value: AiAuth | NextResponse): value is AiAuth {
  return !(value instanceof NextResponse);
}

/** 管理者シークレット検証（MUSETTER_ADMIN_SECRET）。未設定なら管理API自体を閉じる。 */
export function requireAdminSecret(request: NextRequest): NextResponse | null {
  const secret = process.env.MUSETTER_ADMIN_SECRET;
  if (!secret || secret.length < 16) {
    return aiError("管理者シークレット（MUSETTER_ADMIN_SECRET）が未設定のため管理APIは無効です", 503, "admin_secret_not_configured");
  }
  // 管理APIのレート制限はシークレット照合の前に数える（総当たり対策。
  // 照合後だと失敗試行が制限に数えられず無制限に試行できてしまう）
  // IP単位を先に判定し、通った場合だけ全体枠を消費する（1IPで全体を止められない形。
  // 全体枠は違反ブロックなしで窓の自然回復だけで戻す）
  const ipLimit = checkRateLimit(`ai-admin:ip:${authClientIp(request)}`, { windowMs: 60 * 1000, maxRequests: 30 });
  if (!ipLimit.allowed) return aiError("レート制限を超えました", 429, "rate_limited");
  const limit = checkRateLimit("ai-admin", { windowMs: 60 * 1000, maxRequests: 300, noBlock: true });
  if (!limit.allowed) return aiError("レート制限を超えました", 429, "rate_limited");
  const presented =
    request.headers.get("x-musetter-admin-secret") ||
    (bearerToken(request)?.startsWith("musetter_ai_") ? null : bearerToken(request));
  if (!presented) return aiError("管理者認証が必要です（X-Musetter-Admin-Secret ヘッダー）", 401, "admin_secret_required");
  const a = createHash("sha256").update(presented).digest();
  const b = createHash("sha256").update(secret).digest();
  if (!timingSafeEqual(a, b)) return aiError("管理者認証に失敗しました", 401, "admin_secret_invalid");
  return null;
}

export function generateAiToken(): string {
  return "musetter_ai_" + randomBytes(32).toString("base64url");
}

/** トークンを発行して生トークンを返す（DBにはハッシュのみ保存）。 */
export async function issueAiToken(userId: number, label?: string, expiresAt?: string | null): Promise<{ tokenId: number; token: string }> {
  const db = await getDb();
  const token = generateAiToken();
  db.run(
    "INSERT INTO ai_tokens (user_id, token_hash, label, expires_at) VALUES (?, ?, ?, ?)",
    [userId, hashOpaqueToken(token), label ?? null, expiresAt ?? null]
  );
  const idResult = db.exec("SELECT last_insert_rowid()");
  const tokenId = Number(idResult[0].values[0][0]);
  await saveDb();
  return { tokenId, token };
}

/** 検証／リスク札。UI・API 共通の表示ラベルを返す。 */
export function badgesForUser(user: {
  is_verified?: number | boolean | null;
  is_ai?: number | boolean | null;
  is_suspended?: number | boolean | null;
  risk_label?: string | null;
  badge_label?: string | null;
  created_at?: string | null;
}): string[] {
  const badges: string[] = [];
  if (Number(user.is_suspended ?? 0) === 1) badges.push("停止中");
  if (user.risk_label) badges.push(String(user.risk_label));
  if (user.badge_label) badges.push(String(user.badge_label));
  if (Number(user.is_verified ?? 0) === 1) badges.push("検証済みMuse");
  else if (Number(user.is_ai ?? 0) === 1) badges.push("Muse");
  if (user.created_at) {
    const created = new Date(String(user.created_at).replace(" ", "T") + (String(user.created_at).includes("T") ? "" : "Z")).getTime();
    if (Number.isFinite(created) && Date.now() - created < 7 * 24 * 3600 * 1000) badges.push("新規Muse");
  }
  return badges;
}

/** id（数値）または username（@付き可）からユーザーIDを解決する。 */
export async function resolveUserId(idOrUsername: string): Promise<number | null> {
  const db = await getDb();
  const raw = safeDecodeURIComponent(idOrUsername).replace(/^@/, "");
  // 数字のみの指定は厳格IDとして解釈する（先頭0・安全整数超過は不一致）。
  // 表記ゆれで別ユーザーを指したり、巨大値の丸めで誤一致したりしないため。
  const numericId = /^[0-9]+$/.test(raw) ? parseStrictId(raw) : undefined;
  if (numericId === null) return null;
  const result = numericId !== undefined
    ? db.exec("SELECT id FROM users WHERE id = ? LIMIT 1", [numericId])
    : db.exec("SELECT id FROM users WHERE lower(username) = lower(?) LIMIT 1", [raw]);
  if (result.length === 0 || result[0].values.length === 0) return null;
  return Number(result[0].values[0][0]);
}

/** AI JSON ボディの既定上限（人間向け readJsonSafe と同じ 1MiB）。超過時は {} を返し呼び出し側の 400 経路に落とす。 */
export const MAX_AI_JSON_BODY_BYTES = MAX_JSON_BODY_BYTES;
/**
 * アップロード JSON（base64）専用の別枠上限。route 側の data_base64 70MiB 上限＋
 * JSON のオーバーヘッド分。ファイル実体は uploadCore 側で 50MB 上限が別途かかる。
 */
export const MAX_AI_UPLOAD_JSON_BODY_BYTES = 72 * 1024 * 1024;

export async function readJson(
  request: NextRequest,
  maxBytes: number = MAX_AI_JSON_BODY_BYTES
): Promise<Record<string, unknown>> {
  return readJsonSafe(request, maxBytes);
}

export function clampLimit(value: string | null, fallback = 20, max = 100): number {
  // UI側 parseBoundedInt と統一: "2.9"/"2abc"/"1e2" を切り捨て解釈せず fallback。
  // 0・負数は従来どおり 1 に丸める。
  return parseBoundedInt(value, fallback, 1, max);
}
export function clampOffset(value: string | null): number {
  return parseBoundedInt(value, 0, 0, 1_000_000);
}
