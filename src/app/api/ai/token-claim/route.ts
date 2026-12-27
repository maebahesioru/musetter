import { NextRequest } from "next/server";

import { aiError, getDb, guard, input, issued, limit, str } from "@/lib/ai";
import { logAudit } from "@/lib/audit";
import { authClientIp } from "@/lib/authClientIp";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { redeemTokenClaim } from "@/lib/tokenClaim";

export const POST = (r: NextRequest) =>
  guard(async () => {
    const cap = (key: string, max: number, noBlock?: boolean) =>
      limit(
        "token-claim:" + key,
        max,
        "試行回数の上限に達しました。しばらく待ってから再試行してください。",
        3600000,
        noBlock,
      );
    cap("ip:" + authClientIp(r), 20);
    cap("global", 200, true);
    const code = str((await input(r)).code).trim();
    await getDb();
    const fresh = redeemTokenClaim(code);
    logAudit("ai_token_issue", {
      userId: fresh.userId,
      ipAddress: authClientIp(r),
      userAgent: r.headers.get("user-agent"),
      details: JSON.stringify({ via: "token_claim" }),
    });
    return issued(fresh, getSiteBaseUrl(r), "旧トークンは失効済みです。", {
      reissued: true,
    });
  }, aiError);
