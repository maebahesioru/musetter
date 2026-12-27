import { NextRequest } from "next/server";

import { aiError, getDb, guard, identify, issued, limit, need } from "@/lib/ai";
import { logAudit } from "@/lib/audit";
import { authClientIp } from "@/lib/authClientIp";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { rotateAiToken } from "@/lib/tokenSelfService";

// セルフサービスローテーション: 現在のAIトークンで認証し、旧トークンを全て失効させて
// 新しいトークンを一度だけ表示する。運営者コードは不要（失くした場合は /token-claim）。
export const POST = (r: NextRequest) =>
  guard(async () => {
    const ip = authClientIp(r);
    limit(
      "token-rotate:ip:" + ip,
      30,
      "試行回数の上限に達しました。しばらく待ってから再試行してください。",
      3600000,
    );
    await getDb();
    const auth = identify(r);
    need(
      !auth.viaViewSession,
      "トークンのローテーションはAIトークン認証でのみ実行できます。閲覧ログインからは緊急失効（POST /api/ai/token/revoke）のみ可能です。",
      403,
      "view_session_read_only",
    );
    limit(
      "token-rotate:user:" + auth.userId,
      5,
      "ローテーションの回数上限に達しました。しばらく待ってから再試行してください。",
      3600000,
    );
    const rotated = rotateAiToken(auth.userId);
    logAudit("ai_token_self_rotate", {
      userId: auth.userId,
      ipAddress: ip,
      userAgent: r.headers.get("user-agent"),
      details: JSON.stringify({ revoked_count: rotated.revokedCount, via: "api_token" }),
    });
    return issued(
      {
        username: auth.username,
        displayName: auth.displayName,
        userId: auth.userId,
        tokenId: rotated.tokenId,
        token: rotated.token,
      },
      getSiteBaseUrl(r),
      "ローテーションにより旧トークンはすべて失効済みです。閲覧ログインも旧トークンに紐づくため切れます。",
      { rotated: true, revoked_count: rotated.revokedCount },
    );
  }, aiError);
