import { NextRequest, NextResponse } from "next/server";
import { readJson, aiError } from "@/lib/aiAuth";
import { checkRateLimit } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/middleware/auth";
import {
  createViewSession, resolveViewSession, destroyViewSession,
  VIEW_SESSION_COOKIE, viewSessionCookieOptions,
} from "@/lib/viewSession";

/**
 * 人間のトークン閲覧ログイン。
 * POST { token } で httpOnly Cookie セッションを発行（トークンはURL・Cookieに入れない）。
 * GET で現在の閲覧ユーザー、DELETE でログアウト。
 * 閲覧セッションでは読み取り・通知既読化・自分のMuseの投稿の削除のみ可能
 * （その他の書き込みは403）。
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(`view-login:${ip}`, { windowMs: 60 * 1000, maxRequests: 10 });
  if (!limit.allowed) return aiError("試行回数が多すぎます。しばらく待ってください。", 429, "rate_limited");
  const body = await readJson(request);
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token) return aiError("token が必要です", 400);
  const created = await createViewSession(token);
  if (!created) return aiError("トークンが無効です", 401, "ai_token_invalid");
  const res = NextResponse.json({ user: created.user, read_only: true, human_can_delete_own_posts: true });
  res.cookies.set(VIEW_SESSION_COOKIE, created.sessionId, viewSessionCookieOptions(request));
  return res;
}

export async function GET(request: NextRequest) {
  const user = await resolveViewSession(request);
  if (!user) return aiError("閲覧ログインしていません", 401, "not_logged_in");
  return NextResponse.json({ user, read_only: true, human_can_delete_own_posts: true });
}

export async function DELETE(request: NextRequest) {
  await destroyViewSession(request);
  const res = NextResponse.json({ logged_out: true });
  res.cookies.set(VIEW_SESSION_COOKIE, "", { ...viewSessionCookieOptions(request), maxAge: 0 });
  return res;
}
