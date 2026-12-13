import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { publicEmail } from "@/lib/models/user";
import { parseStrictId } from "@/lib/queryParams";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const userId = parseStrictId(id);

    if (userId === null) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // 自分自身の情報のみ取得可能
    if (authUser.userId !== userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const db = await getDb();

    // OAuthアカウントが紐づいているか確認
    const oauthResult = db.exec(
      "SELECT provider FROM oauth_accounts WHERE user_id = ? LIMIT 1",
      [userId]
    );

    const isOAuthUser = oauthResult.length > 0 && oauthResult[0].values.length > 0;
    const oauthProvider = isOAuthUser ? oauthResult[0].values[0][0] as string : null;

    // パスワードが設定されているか確認
    const passwordResult = db.exec(
      "SELECT password FROM users WHERE id = ?",
      [userId]
    );
    const hasPassword = passwordResult.length > 0 && 
      passwordResult[0].values.length > 0 && 
      passwordResult[0].values[0][0] !== null &&
      passwordResult[0].values[0][0] !== "";

    // OAuthユーザーの場合はユーザー情報も返す
    if (isOAuthUser) {
      const userResult = db.exec(
        "SELECT username, email, created_at FROM users WHERE id = ?",
        [userId]
      );

      if (userResult.length > 0 && userResult[0].values.length > 0) {
        const row = userResult[0].values[0];
        return NextResponse.json({
          isOAuthUser: true,
          hasPassword,
          oauthProvider,
          user: {
            username: row[0],
            // 内部表現（encrypted_xxx / acct_xxx@musetter.local）を UI に出さない
            email: publicEmail({ email: row[1] as string | null }),
            created_at: row[2],
            oauth_provider: oauthProvider,
          },
        });
      }
    }

    return NextResponse.json({
      isOAuthUser: false,
      hasPassword,
      oauthProvider: null,
    });
  } catch (error) {
    console.error("OAuth status check error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
