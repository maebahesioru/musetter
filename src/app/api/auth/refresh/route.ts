import { NextRequest, NextResponse } from "next/server";
import { verifyToken, generateCSRFToken } from "@/lib/jwt";
import { getSessionByToken } from "@/lib/session";
import { rotateSessionTokens } from "@/lib/tokenIssue";
import { parseDbDate } from "@/lib/utils/date";
import { getClientIp, isUserSuspended } from "@/lib/middleware/auth";

export async function POST(request: NextRequest) {
  try {
    const refreshToken = request.cookies.get("refreshToken")?.value;
    
    if (!refreshToken) {
      return NextResponse.json(
        { error: "リフレッシュトークンがありません" },
        { status: 401 }
      );
    }

    // トークンを検証
    const payload = await verifyToken(refreshToken);
    if (!payload || payload.type !== "refresh") {
      return NextResponse.json(
        { error: "無効なリフレッシュトークンです" },
        { status: 401 }
      );
    }

    // セッションを確認
    const session = await getSessionByToken(refreshToken);
    if (!session || parseDbDate(session.expires_at) < new Date()) {
      return NextResponse.json(
        { error: "セッションが期限切れです" },
        { status: 401 }
      );
    }

    // 停止されたアカウントのトークンは更新しない
    if (await isUserSuspended(payload.userId)) {
      return NextResponse.json(
        { error: "このアカウントは停止されています。管理者にお問い合わせください。" },
        { status: 403 }
      );
    }
    // 現在のユーザー名をDBから引き直す。
    // トークン内の username は発行時点の値なので、改名後にリフレッシュすると
    // 古い名前が新しいトークンへ引き継がれてしまう（2FA設定のURIなどがずれる）。
    const { getDb } = await import("@/lib/db");
    const db = await getDb();
    const nameResult = db.exec("SELECT username FROM users WHERE id = ?", [payload.userId]);
    const currentUsername = nameResult.length > 0 && nameResult[0].values.length > 0
      ? String(nameResult[0].values[0][0])
      : payload.username;

    const ipAddress = getClientIp(request);
    const userAgent = request.headers.get("user-agent") || "unknown";

    // セッション行は維持したままリフレッシュトークンだけを差し替える。
    // セッションIDを作り直すと、そのセッションに束縛されたアクセストークンまで
    // 失効し、複数タブの 401→refresh が競合してしまうため。
    const rotated = await rotateSessionTokens(
      session.id,
      payload.userId,
      currentUsername,
      refreshToken
    );
    if (!rotated) {
      return NextResponse.json(
        { error: "無効なリフレッシュトークンです" },
        { status: 401 }
      );
    }
    const { accessToken, refreshToken: newRefreshToken } = rotated;

    // CSRFトークンを生成
    const csrfToken = generateCSRFToken();

    // レスポンスを作成
    const response = NextResponse.json({
      accessToken,
      user: {
        id: payload.userId,
        username: currentUsername,
      },
    });

    // リフレッシュトークンをHttpOnly Cookieに設定
    response.cookies.set("refreshToken", newRefreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60, // 7日
      path: "/",
    });

    // CSRFトークンをCookieに設定（JavaScriptからアクセス可能）
    response.cookies.set("csrfToken", csrfToken, {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax", // strictだとPOSTリクエストで送信されない場合がある
      maxAge: 7 * 24 * 60 * 60,
      path: "/",
    });

    // アクセストークンをHttpOnly Cookieにも設定（ヘッダー未付与のfetchでも認証を通す）
    response.cookies.set("accessToken", accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 15 * 60,
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Token refresh error:", error);
    return NextResponse.json(
      { error: "トークンの更新に失敗しました" },
      { status: 500 }
    );
  }
}
