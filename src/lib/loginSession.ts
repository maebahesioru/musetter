import { NextResponse } from "next/server";
import { generateCSRFToken } from "@/lib/jwt";
import { issueSessionTokens } from "@/lib/tokenIssue";
import { logAudit } from "@/lib/audit";
import { publicEmail } from "@/lib/models/user";

/**
 * ログイン成功時の共通処理（セッション発行＋Cookie 設定）。
 * パスフレーズログイン（/api/auth/signin）とログインキーログイン（/api/auth/login-key）で共用する。
 */

export interface LoginUserLike {
  id: number;
  username: string;
  display_name: string;
  email: string;
  email_verified: number;
}

export async function issueLoginResponse(
  user: LoginUserLike,
  opts: { ipAddress: string; userAgent: string; extra?: Record<string, unknown> }
): Promise<NextResponse> {
  const { ipAddress, userAgent, extra } = opts;
  const emailUnverified = !user.email_verified;

  await logAudit("USER_LOGIN", {
    userId: user.id,
    ipAddress,
    userAgent,
    details: "Login successful",
  });

  // ログイン履歴
  try {
    const { getDb, saveDb } = await import("@/lib/db");
    const db = await getDb();
    db.run(
      "INSERT INTO login_history (user_id, ip_address, user_agent, success) VALUES (?, ?, ?, ?)",
      [user.id, ipAddress, userAgent, 1]
    );
    await saveDb();
  } catch (e) {
    console.error("Failed to record login history:", e);
  }

  // セッション固定攻撃対策: 同一IP・同一端末（User-Agent）の古いセッションのみ削除
  // 同一IPには NAT 配下の複数端末が同居するため、IP だけで消すと別端末のログインで
  // 既存セッションが即失効する（sid 束縛により当該 accessToken も即 401 になる）
  try {
    const { getDb, saveDb } = await import("@/lib/db");
    const db = await getDb();
    db.run(
      "DELETE FROM sessions WHERE user_id = ? AND ip_address = ? AND IFNULL(user_agent, '') = ?",
      [user.id, ipAddress, userAgent ?? ""]
    );
    await saveDb();
  } catch (e) {
    console.error("Failed to clean old sessions:", e);
  }

  // 期限切れセッションの掃除
  try {
    const { cleanExpiredSessions } = await import("@/lib/session");
    await cleanExpiredSessions();
  } catch (e) {
    console.error("Failed to clean expired sessions:", e);
  }

  // セッション行を作成し、そのセッションに束縛したアクセストークンを発行する
  const { accessToken, refreshToken } = await issueSessionTokens(user.id, user.username, undefined, ipAddress, userAgent);
  const csrfToken = generateCSRFToken();

  const response = NextResponse.json({
    data: {
      user: {
        id: user.id,
        email: publicEmail(user),
        username: user.username,
        display_name: user.display_name,
        email_verified: user.email_verified,
      },
      accessToken,
      emailVerified: Boolean(user.email_verified),
      ...(emailUnverified ? { warning: "email_unverified" } : {}),
      ...(extra ?? {}),
    },
  });

  response.cookies.set("refreshToken", refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60,
    path: "/",
  });

  response.cookies.set("csrfToken", csrfToken, {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60,
    path: "/",
  });

  response.cookies.set("accessToken", accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 15 * 60,
    path: "/",
  });

  return response;
}
