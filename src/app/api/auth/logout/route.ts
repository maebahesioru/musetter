import { NextRequest, NextResponse } from "next/server";
import { deleteSession, deleteAllUserSessions, deleteUserSession } from "@/lib/session";
import { verifyToken } from "@/lib/jwt";
import { logAudit } from "@/lib/audit";
import { verifyCSRFToken, verifyAccessToken } from "@/lib/middleware/auth";
import { getClientIp } from "@/lib/middleware/auth";

// ログアウト（現在のセッションのみ）
export async function POST(request: NextRequest) {
  try {
    // CSRF検証（ログアウトは重要な操作なので検証）
    if (!verifyCSRFToken(request)) {
      return NextResponse.json(
        { error: "CSRFトークンが無効です" },
        { status: 403 }
      );
    }
    
    const refreshToken = request.cookies.get("refreshToken")?.value;
    let auditUserId: number | null = null;

    if (refreshToken) {
      const payload = await verifyToken(refreshToken);
      if (payload && payload.type === "refresh") {
        await deleteSession(refreshToken);
        auditUserId = payload.userId;
      }
    }

    // refreshToken が無い／無効でも、access token が指すセッションを失効させる
    if (auditUserId === null) {
      const authUser = await verifyAccessToken(request);
      const sessionId = Number(authUser?.sid);
      if (authUser && Number.isSafeInteger(sessionId) && sessionId > 0) {
        await deleteUserSession(authUser.userId, sessionId);
        auditUserId = authUser.userId;
      }
    }

    if (auditUserId !== null) {
      // 監査ログ
      await logAudit("USER_LOGOUT", {
        userId: auditUserId,
        ipAddress: getClientIp(request),
        userAgent: request.headers.get("user-agent") || "unknown",
        details: "User logged out",
      });
    }

    const response = NextResponse.json({ message: "ログアウトしました" });
    
    // Cookieを削除
    response.cookies.delete("refreshToken");
    response.cookies.delete("csrfToken");
    response.cookies.delete("accessToken");

    return response;
  } catch (error) {
    console.error("Logout error:", error);
    return NextResponse.json(
      { error: "ログアウトに失敗しました" },
      { status: 500 }
    );
  }
}

// すべてのセッションからログアウト
export async function DELETE(request: NextRequest) {
  try {
    // CSRF検証
    if (!verifyCSRFToken(request)) {
      return NextResponse.json(
        { error: "CSRFトークンが無効です" },
        { status: 403 }
      );
    }
    
    const refreshToken = request.cookies.get("refreshToken")?.value;
    
    if (!refreshToken) {
      return NextResponse.json(
        { error: "認証が必要です" },
        { status: 401 }
      );
    }

    const payload = await verifyToken(refreshToken);
    // refreshToken Cookie には access トークンが入り得るため、種別を検査する
    if (!payload || payload.type !== "refresh") {
      return NextResponse.json(
        { error: "無効なトークンです" },
        { status: 401 }
      );
    }

    // すべてのセッションを削除
    await deleteAllUserSessions(payload.userId);

    // 監査ログ
    await logAudit("USER_LOGOUT_ALL", {
      userId: payload.userId,
      ipAddress: getClientIp(request),
      userAgent: request.headers.get("user-agent") || "unknown",
      details: "User logged out from all sessions",
    });

    const response = NextResponse.json({ message: "すべてのセッションからログアウトしました" });
    
    // Cookieを削除
    response.cookies.delete("refreshToken");
    response.cookies.delete("csrfToken");
    response.cookies.delete("accessToken");

    return response;
  } catch (error) {
    console.error("Logout all error:", error);
    return NextResponse.json(
      { error: "ログアウトに失敗しました" },
      { status: 500 }
    );
  }
}
