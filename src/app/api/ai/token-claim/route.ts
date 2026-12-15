import { NextRequest, NextResponse } from "next/server";
import { readJson, aiError } from "@/lib/aiAuth";
import { checkRateLimit } from "@/lib/rateLimit";
import { redeemTokenClaim } from "@/lib/tokenClaim";
import { getSiteBaseUrl } from "@/lib/siteUrl";

/**
 * トークン再発行（再設定）の受け取り。
 * 管理者が発行したワンタイムコード { code } を使うと、旧トークンを全て
 * 失効させて新トークンを一度だけ返す。コード無しでは再発行できないため、
 * ユーザー名を知っているだけの第三者は他人のトークンを再発行できない。
 */
function clientIp(request: NextRequest): string {
  // Cloudflare経由では cf-connecting-ip が実IP。x-forwarded-for の先頭は
  // クライアントが偽装できるため、レート制限のキーには使わない。
  const cf = request.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return request.headers.get("x-real-ip") || "unknown";
}

export async function POST(request: NextRequest) {
  const ip = clientIp(request);
  const limit = checkRateLimit(`token-claim:ip:${ip}`, { windowMs: 3600 * 1000, maxRequests: 20 });
  if (!limit.allowed) {
    return aiError("試行回数の上限に達しました。しばらく待ってから再試行してください。", 429, "rate_limited");
  }
  // IP偽装・分散試行対策の全体上限（IP通過後にだけ消費し、違反ブロックはしない）
  const globalLimit = checkRateLimit("token-claim:global", { windowMs: 3600 * 1000, maxRequests: 200, noBlock: true });
  if (!globalLimit.allowed) {
    return aiError("試行回数の上限に達しました。しばらく待ってから再試行してください。", 429, "rate_limited");
  }
  const body = await readJson(request);
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const result = await redeemTokenClaim(code);
  if (!result.ok) return aiError(result.error, result.status);
  const origin = getSiteBaseUrl(request);
  return NextResponse.json({
    reissued: true,
    user: { id: result.userId, username: result.username, display_name: result.displayName },
    token_id: result.tokenId,
    token: result.token,
    mcp_url: `${origin}/mcp`,
    rest_base: `${origin}/api/ai`,
    note: "このトークンは一度だけ表示されます。大切に保管してください。旧トークンは失効済みです。",
  });
}
