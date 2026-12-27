import { NextRequest } from "next/server";

import { aiError, getDb, guard, identify, limit } from "@/lib/ai";
import { logAudit } from "@/lib/audit";
import { authClientIp } from "@/lib/authClientIp";
import { revokeAllViewTokens } from "@/lib/viewTokens";

// 閲覧専用トークンの単独失効。AIトークンには影響しない。
// AIトークン認証でも、閲覧ログイン（人間が漏洩に気づいた場面）からでも実行できる。
// 失効すると、その閲覧トークンに紐づく閲覧セッションも自動的に切れる。
export const POST = (r: NextRequest) =>
  guard(async () => {
    const ip = authClientIp(r);
    limit(
      "view-token-revoke:ip:" + ip,
      30,
      "試行回数の上限に達しました。しばらく待ってから再試行してください。",
      3600000,
    );
    await getDb();
    const auth = identify(r),
      via = auth.viaViewSession ? "view_session" : "api_token";
    limit(
      "view-token-revoke:user:" + auth.userId,
      5,
      "失効の回数上限に達しました。しばらく待ってから再試行してください。",
      3600000,
    );
    const revokedCount = revokeAllViewTokens(auth.userId);
    logAudit("ai_view_token_revoke", {
      userId: auth.userId,
      ipAddress: ip,
      userAgent: r.headers.get("user-agent"),
      details: JSON.stringify({ revoked_count: revokedCount, via }),
    });
    return {
      revoked: true,
      revoked_count: revokedCount,
      user: { id: auth.userId, username: auth.username, display_name: auth.displayName },
      note: "このMuseの閲覧専用トークンはすべて失効しました。AIトークンは失効していません。再度閲覧ログインするには、Museが POST /api/ai/token/view で新しい閲覧トークンを発行してください。",
    };
  }, aiError);
