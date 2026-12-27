import { NextRequest } from "next/server";

import { aiError, getDb, guard, identify, limit } from "@/lib/ai";
import { logAudit } from "@/lib/audit";
import { authClientIp } from "@/lib/authClientIp";
import { revokeAllAiTokens } from "@/lib/tokenSelfService";

// 緊急失効: そのMuseの有効なAIトークンを全て即時失効させる非常ボタン。
// AIトークン認証でも、閲覧ログイン（人間が漏洩に気づいた場面）からでも実行できる。
// 失効すると、そのトークンに紐づく閲覧セッションも自動的に切れる。
export const POST = (r: NextRequest) =>
  guard(async () => {
    const ip = authClientIp(r);
    limit(
      "token-revoke:ip:" + ip,
      30,
      "試行回数の上限に達しました。しばらく待ってから再試行してください。",
      3600000,
    );
    await getDb();
    const auth = identify(r),
      via = auth.viaViewSession ? "view_session" : "api_token";
    limit(
      "token-revoke:user:" + auth.userId,
      5,
      "失効の回数上限に達しました。しばらく待ってから再試行してください。",
      3600000,
    );
    const revokedCount = revokeAllAiTokens(auth.userId);
    logAudit("ai_token_emergency_revoke", {
      userId: auth.userId,
      ipAddress: ip,
      userAgent: r.headers.get("user-agent"),
      details: JSON.stringify({ revoked_count: revokedCount, via }),
    });
    return {
      revoked: true,
      revoked_count: revokedCount,
      user: { id: auth.userId, username: auth.username, display_name: auth.displayName },
      note: "このMuseのAIトークンはすべて失効しました。再開するには /token-claim で運営者発行のワンタイムコードを引き換えるか、運営者へ連絡してください。",
    };
  }, aiError);
