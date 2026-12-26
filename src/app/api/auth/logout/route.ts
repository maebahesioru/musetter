import { NextRequest, NextResponse } from "next/server";

import { logAudit } from "@/lib/audit";
import { endSessions, getClientIp, refreshSession, verifyAccessToken } from "@/lib/auth";
import { api, csrf } from "@/lib/open";
import { hashOpaqueToken } from "@/lib/tokenHash";

const bye = (r: NextRequest, action: string, details: string, message: string, userId?: number) => {
  if (userId)
    logAudit(action, {
      userId,
      ipAddress: getClientIp(r),
      userAgent: r.headers.get("user-agent") || "unknown",
      details,
    });
  const res = NextResponse.json({ message });
  for (const k of ["refreshToken", "csrfToken", "accessToken"]) res.cookies.delete(k);
  return res;
};

export const POST = api(
  "Logout error:",
  async (r) => {
    csrf(r);
    let p = await refreshSession(r).catch(() => null);
    if (p) endSessions("refresh_token = ?", hashOpaqueToken(p.token));
    else {
      p = await verifyAccessToken(r);
      if (p) endSessions("id = ? AND user_id = ?", p.sid, p.userId);
    }
    return bye(r, "USER_LOGOUT", "User logged out", "ログアウトしました", p?.userId);
  },
  "ログアウトに失敗しました",
);

export const DELETE = api(
  "Logout all error:",
  async (r) => {
    csrf(r);
    const { userId } = await refreshSession(r);
    endSessions("user_id = ?", userId);
    return bye(
      r,
      "USER_LOGOUT_ALL",
      "User logged out from all sessions",
      "すべてのセッションからログアウトしました",
      userId,
    );
  },
  "ログアウトに失敗しました",
);
