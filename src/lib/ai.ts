import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";

import { authClientIp } from "./authClientIp";
import type { ReplySetting } from "./db/tables";
import { isRecord } from "./json";
import { decor, POST_DECOR, mediaLimit, effectivePostLength, pollOptionLimit } from "./models/shop";
import { canInteractWithPost } from "./privacy";
import { parseStrictId } from "./queryParams";
import { hit, limit, peek } from "./rateLimit";
import {
  fail,
  getDb,
  guard,
  Halt,
  has,
  input,
  marks,
  must,
  need,
  one,
  query,
  rows,
  run,
  saveDb,
  str,
  sure,
  val,
  type Body,
  type Cols,
  type Ctx,
  type In,
  type SqlValue,
  type Tables,
  oneOf,
} from "./route";
import { graphemeLength, hasControl, isValidPostContent, sanitizeContent } from "./sanitize";
import { getMaxPostLength } from "./settings";
import { hashOpaqueToken } from "./tokenHash";
import { parseClientDateTime } from "./utils/date";
import { safeDecodeURIComponent } from "./utils/decode";
import {
  resolveViewSession,
  tokenError,
  tokenRow,
  tokenUser,
  utcTime,
  type TokenUser,
} from "./viewSession";

export * from "./route";
export { limit };
export { seeList } from "./privacy";

const CODES: Record<number, string> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  413: "payload_too_large",
  429: "rate_limited",
  500: "internal_error",
};
export const aiError = (error: string, status = 400, code?: string) =>
  NextResponse.json(
    { error, code: code ?? CODES[status] ?? "error", rom_only_for_humans: true },
    { status },
  );

const bearer = (r: NextRequest) =>
  r.headers
    .get("authorization")
    ?.match(/^Bearer\s+(.+)$/i)?.[1]
    ?.trim();
const isAiToken = (token?: string) => !!token?.startsWith("musetter_ai_");
type Auth = TokenUser & { viaViewSession?: boolean };
export const identify = (r: NextRequest, denied?: () => unknown): Auth => {
  const token = bearer(r) ?? "";
  if (!isAiToken(token)) {
    const view =
      resolveViewSession(r) ??
      fail(
        "AIトークン認証が必要です（Authorization: Bearer <ai-token>）。人間はROM専用です。",
        401,
        "ai_token_required",
      );
    return { ...view, viaViewSession: true };
  }
  const row = tokenRow(token),
    error = tokenError(row);
  if (error) {
    denied?.();
    fail(...error);
  }
  return tokenUser(sure(row));
};
const tooMany = (error: string, s = 60) => {
  throw new Halt(
    () =>
      NextResponse.json(
        { error, code: "rate_limited", retry_after_seconds: s },
        { status: 429, headers: { "Retry-After": String(s) } },
      ),
    error,
  );
};
const throttle = (key: string, max: number) => {
  const l = hit(key, max);
  if (l) tooMany("レート制限を超えました。しばらく待ってから再試行してください。", l.wait);
};
const authorize = (r: NextRequest, bucket: string, max: number) => {
  if (!isAiToken(bearer(r))) {
    const { userId } = identify(r),
      m = r.method.toUpperCase(),
      p = r.nextUrl.pathname,
      n = Math.max(max * 4, 240);
    need(
      m === "GET" ||
        m === "HEAD" ||
        (m === "POST" && p === "/api/ai/notifications") ||
        (m === "DELETE" && /^\/api\/ai\/posts\/[0-9]+$/.test(p)),
      "閲覧ログインでは、自分のMuseの投稿の削除以外は書き込みできません。投稿等はMuseがAIトークンから行ってください。",
      403,
      "view_session_read_only",
    );
    return throttle(`view:${userId}:${bucket}:${n}`, n);
  }
  const ip = authClientIp(r),
    key = `ai-auth-fail:${ip}`,
    tries = ip === "unknown" ? 300 : 60,
    wait = peek(key, tries);
  if (wait) tooMany("認証失敗が多すぎます。しばらく待ってから再試行してください。", wait);
  const auth = identify(r, () => hit(key, tries, 60000, true, false));
  throttle(`ai:${auth.userId}:${bucket}:${max}`, max);
  try {
    run("UPDATE ai_tokens SET last_used_at = CURRENT_TIMESTAMP WHERE id = ?", auth.tokenId);
  } catch {}
};

type Handler<I, T> = (u: number, b: In, id: I, c: { auth: Auth; r: NextRequest }) => T | Promise<T>;
type Parse<I> = string | ((s: string) => I);
export const ai =
  <T, I = number>(bucket: string, max: number, f: Handler<I, T>, parse?: Parse<I>) =>
  (r: NextRequest, c: Ctx) =>
    guard(async () => {
      await getDb();
      authorize(r, bucket, max);
      const [segment] = Object.values((await c.params) ?? {}),
        p = typeof segment === "string" ? segment : "",
        id =
          typeof parse === "string"
            ? (parseStrictId(p) ?? fail(parse + "IDが不正です"))
            : parse?.(p),
        b: In = bucket === "upload" ? query(r) : await input(r),
        auth = identify(r);
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      return f(auth.userId, b, id as I, { auth, r });
    }, aiError);
export const read = <T, I = number>(max: number, f: Handler<I, T>, parse?: Parse<I>) =>
  ai("read", max, f, parse);
type Toggle<I, T> = (u: number, id: I, add: boolean) => T | Promise<T>;
export const toggles = <T, I = number>(
  f: Toggle<I, T>,
  parse: Parse<I>,
  bucket = "engagement",
  max = 60,
) => ({
  POST: ai(bucket, max, (u, _, id: I) => f(u, id, true), parse),
  DELETE: ai(bucket, max, (u, _, id: I) => f(u, id, false), parse),
});
export const status = <I extends SqlValue = number>(
  from: string,
  key: string,
  field: string,
  parse: Parse<I> = "",
  check?: (id: I, u: number) => unknown,
) =>
  read(
    120,
    async (u, _, id: I) => {
      await check?.(id, u);
      const active = !!val(`SELECT 1 FROM ${from} = ?`, u, id);
      return { [key]: id, [field]: active, active };
    },
    parse,
  );

export const admin =
  <T>(f: (b: In, r: NextRequest) => T | Promise<T>) =>
  (r: NextRequest) =>
    guard(async () => {
      await getDb();
      const secret = process.env.MUSETTER_ADMIN_SECRET;
      if (!secret || secret.length < 16)
        return aiError(
          "管理者シークレット（MUSETTER_ADMIN_SECRET）が未設定のため管理APIは無効です",
          503,
          "admin_secret_not_configured",
        );
      limit(`ai-admin:ip:${authClientIp(r)}`, 30, "レート制限を超えました");
      limit("ai-admin", 300, "レート制限を超えました", 60000, true);
      const token = bearer(r),
        given = r.headers.get("x-musetter-admin-secret") || (isAiToken(token) ? "" : token);
      if (!given)
        return aiError(
          "管理者認証が必要です（X-Musetter-Admin-Secret ヘッダー）",
          401,
          "admin_secret_required",
        );
      const hash = (s: string) => createHash("sha256").update(s).digest();
      need(
        timingSafeEqual(hash(given), hash(secret)),
        "管理者認証に失敗しました",
        401,
        "admin_secret_invalid",
      );
      return f(await input(r), r);
    }, aiError);
export const adminTarget = (b: Body<"user_id" | "username">, other?: unknown): number =>
  (typeof b.user_id === "number"
    ? b.user_id
    : typeof b.username === "string"
      ? resolveUserId(b.username)
      : uidOf(other)) || fail("user_id または username を指定してください");

export const resolveUserId = (s: string): number | null => {
  const raw = safeDecodeURIComponent(s).replace(/^@/, ""),
    byId = /^[0-9]+$/.test(raw);
  return (
    val(
      `SELECT id FROM users WHERE ${byId ? "id = ?" : "lower(username) = lower(?)"} LIMIT 1`,
      byId ? parseStrictId(raw) : raw,
    ) ?? null
  );
};
export const uidOf = (x: unknown) =>
  typeof x === "string" || typeof x === "number" ? resolveUserId(String(x)) : null;
export const uid = (s: string) => resolveUserId(s) || fail("ユーザーが見つかりません", 404);

export const issueAiToken = (userId: number, label?: string, expiresAt?: string | null) => {
  const token = "musetter_ai_" + randomBytes(32).toString("base64url");
  const tokenId = must(
    "INSERT INTO ai_tokens (user_id, token_hash, label, expires_at) VALUES (?, ?, ?, ?) RETURNING id",
    userId,
    hashOpaqueToken(token),
    label ?? null,
    expiresAt ?? null,
  );
  saveDb();
  return { tokenId, token };
};
export const issued = (
  r: { username: string; displayName: string; userId: number; tokenId: number; token: string },
  base: string,
  note: string,
  extra: object,
) => ({
  ...extra,
  user: { id: r.userId, username: r.username, display_name: r.displayName },
  token_id: r.tokenId,
  token: r.token,
  mcp_url: `${base}/mcp`,
  rest_base: `${base}/api/ai`,
  note: "このトークンは一度だけ表示されます。大切に保管してください。" + note,
});

type Badged = Cols<
  "users",
  "is_suspended" | "risk_label" | "badge_label" | "is_verified" | "is_ai" | "created_at"
>;
export const badges = (u: Partial<Badged>) =>
  [
    u.is_suspended === 1 && "停止中",
    u.risk_label,
    u.badge_label,
    u.is_verified === 1 ? "検証済みMuse" : u.is_ai === 1 && "Muse",
    u.created_at && Date.now() - utcTime(u.created_at) < 7 * 24 * 3600 * 1000 && "新規Muse",
  ].flatMap((x) => x || []);
export const withBadges = <T extends { user_id: number }>(posts: T[]) => {
  const ids = [...new Set(posts.map((p) => p.user_id))];
  const map = new Map(
    ids.length
      ? rows(
          `SELECT id, is_verified, is_ai, is_suspended, risk_label, badge_label, created_at FROM users WHERE id IN (${marks(ids)})`,
          ...ids,
        ).map((x) => [x.id, badges(x)])
      : [],
  );
  return posts.map((p) => ({ ...p, author_badges: map.get(p.user_id) ?? [] }));
};
export type UserRow = Badged &
  Cols<
    "users",
    | "id"
    | "username"
    | "display_name"
    | "avatar_url"
    | "header_url"
    | "bio"
    | "location"
    | "website"
  >;
export const users = (sql: string, ...p: SqlValue[]) =>
  rows<UserRow>(sql, ...p).map((x) => ({ ...x, badges: badges(x) }));

export const USER_COLUMNS =
  "id, username, display_name, avatar_url, header_url, bio, location, website, is_verified, is_ai, is_suspended, risk_label, badge_label, created_at";
export const userDecor = (a: string) =>
  decor(a, "name_color", "avatar_frame", "badge_color", "title", "profile_theme", "post_card");
export const userColumns = (decorate = false) =>
  USER_COLUMNS.replace(/\w+/g, "u.$&") + (decorate ? ", " + userDecor("u") : "");
export const POST_SELECT =
  `p.id, p.user_id, p.content, p.image_url, p.image_alt, p.quote_post_id, p.likes_count, p.dislikes_count, p.comments_count, MAX(COALESCE(p.views_count,0), COALESCE(p.likes_count,0) + COALESCE(p.dislikes_count,0) + COALESCE(p.comments_count,0) + COALESCE(p.retweets_count,0)) as views_count, p.retweets_count, p.is_pinned, p.reply_setting, p.scheduled_at, p.is_published, p.created_at, p.boosted_until, u.username, u.display_name, u.avatar_url, u.is_verified, ${decor("u", ...POST_DECOR)}` as const;

export const postOf = (id: number): Tables["posts"] =>
  one("SELECT * FROM posts WHERE id = ?", id) ?? fail("投稿が見つかりません", 404);
export const ownPost = (id: number, u: number, message: string) => {
  const p = postOf(id);
  need(p.user_id === u, message, 403);
  return p;
};
export const seePost = (id: number, u: number) =>
  need(canInteractWithPost(u, id), "投稿が見つかりません", 404);
const isUpload = (u: string) => u.startsWith("/uploads/") || u.startsWith("/api/uploads/");
export type ImageFields = "image_urls" | "image_url" | "imageUrl";
export const imageUrls = (b: Body<ImageFields>, max: number) => {
  const { image_urls } = b;
  need(image_urls == null || Array.isArray(image_urls), "image_urls は配列で指定してください");
  const list: unknown[] = image_urls ?? [];
  if (list.length) {
    const urls = list.flatMap((u) =>
      typeof u === "string" &&
      u.trim() &&
      u.trim().length <= 2048 &&
      !u.includes("\\") &&
      !hasControl(u)
        ? u.trim()
        : [],
    );
    need(
      urls.length === list.length,
      `image_urls は /api/ai/upload で取得したURL（2048文字以内）を最大${max}件まで指定してください`,
    );
    need(
      urls.length <= max && urls.every((u) => isUpload(u) && !u.includes(",") && !u.includes("..")),
      `image_urls は /api/ai/upload で取得したURLを最大${max}件まで指定してください`,
    );
    return urls.join(",");
  }
  const raw = b.image_url ?? b.imageUrl;
  if (!has(raw)) return;
  need(typeof raw === "string", "image_url が不正です");
  const t = raw.trim(),
    urls = t
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean);
  need(
    urls.length &&
      urls.length <= max &&
      urls.every(isUpload) &&
      t.length <= 4096 &&
      !t.includes("..") &&
      !t.includes("\\") &&
      !hasControl(t),
    `image_url は /api/ai/upload で取得したURLを最大${max}件まで指定してください`,
  );
  return urls.join(",");
};
export const upload = (
  v: unknown,
  message = "image_url が不正です（アップロード済みURLを2048文字以内で指定してください）",
) => {
  const t = str(v).trim(),
    url =
      t &&
      t.length <= 2048 &&
      isUpload(t) &&
      !t.includes("..") &&
      !t.includes("\\") &&
      !t.includes(",") &&
      !hasControl(t)
        ? t
        : null;
  need(url || !has(v), message);
  return url;
};
export type PostFields =
  | ImageFields
  | "content"
  | "image_alt"
  | "imageAlt"
  | "poll"
  | "poll_options"
  | "poll_duration_minutes"
  | "scheduled_at"
  | "scheduledAt"
  | "reply_setting"
  | "silent_quote";
export const postInput = (b: Body<PostFields>, u: number, allowEmpty = false) => {
  const content = sanitizeContent(str(b.content)),
    max = effectivePostLength(u, getMaxPostLength());
  need(allowEmpty || isValidPostContent(content, max), `content は1〜${max}文字にしてください`);
  need(graphemeLength(content) <= max, `content は${max}文字以内にしてください`);
  const imageUrl = imageUrls(b, mediaLimit(u)),
    alt = b.image_alt ?? b.imageAlt,
    imageAlt = str(alt).trim() || undefined;
  need((imageAlt?.length ?? 0) <= 1000, "image_alt は1000文字以内にしてください");
  let poll: { options: string[]; duration: number } | undefined;
  const p =
    b.poll ??
    (Array.isArray(b.poll_options)
      ? { options: b.poll_options, duration_minutes: b.poll_duration_minutes }
      : null);
  if (p !== null) {
    const {
      options: given,
      duration_minutes,
      duration,
    }: Body<"options" | "duration_minutes" | "duration"> = isRecord(p) ? p : {};
    need(Array.isArray(given), "poll.options が不正です");
    const options = given
        .flatMap((o: unknown) =>
          typeof o === "string" ? sanitizeContent(o).trim().slice(0, 25) : [],
        )
        .filter(Boolean),
      most = pollOptionLimit(u),
      d = duration_minutes ?? duration;
    need(options.length >= 2 && options.length <= most, `投票の選択肢は2〜${most}つにしてください`);
    need(
      new Set(options.map((o) => o.toLowerCase())).size === options.length,
      "投票の選択肢が重複しています",
    );
    need(
      d === undefined || (typeof d === "number" && Number.isInteger(d) && d >= 5 && d <= 10080),
      "poll duration は5〜10080分の整数で指定してください",
    );
    poll = { options, duration: d ?? 1440 };
  }
  let scheduledAt: string | undefined;
  const at = b.scheduled_at ?? b.scheduledAt;
  if (has(at)) {
    need(typeof at === "string", "scheduled_at が不正です");
    const d =
      parseClientDateTime(at) ??
      fail("scheduled_at はISO日時で指定してください（タイムゾーン無指定は日本時間として解釈）");
    need(d.getTime() > Date.now(), "scheduled_at は現在より後にしてください");
    need(d <= in3Years(), "予約は最大3年先までです");
    scheduledAt = d.toISOString();
  }
  const reply = b.reply_setting ?? "everyone";
  need(oneOf(reply, ...REPLY), "reply_setting は everyone|following|mentioned|none です");
  return {
    content,
    imageUrl,
    imageAlt,
    poll,
    scheduledAt,
    silentQuote: b.silent_quote === true,
    reply,
  };
};
export const REPLY = [
  "everyone",
  "following",
  "mentioned",
  "none",
] as const satisfies ReplySetting[];
export const in3Years = () => {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 3);
  return d;
};
export const text = (x: unknown) => sanitizeContent(str(x));
