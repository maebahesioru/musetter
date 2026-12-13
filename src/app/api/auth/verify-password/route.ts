import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { addPepper, isPepperConfigured } from "@/lib/crypto";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { checkRateLimit } from "@/lib/rateLimit";
import { getUserOwnEmail } from "@/lib/models/user";

export async function POST(request: NextRequest) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWT認証
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // パスワード総当たり防止（アカウント単位。15分で10回まで）
    const rateLimit = checkRateLimit(`verify-password:${authUser.userId}`, {
      windowMs: 15 * 60 * 1000,
      maxRequests: 10,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "試行回数が多すぎます。しばらく待ってから再試行してください" },
        { status: 429 }
      );
    }

    const { password } = await readJsonSafe(request);

    if (typeof password !== "string" || !password) {
      return NextResponse.json(
        { error: "パスワードが必要です" },
        { status: 400 }
      );
    }

    // 認証済みユーザーのIDを使用（リクエストのuserIdは無視）
    const userId = authUser.userId;

    const db = await getDb();
    const result = db.exec(
      "SELECT id, username, password, created_at, account_number FROM users WHERE id = ?",
      [userId]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json(
        { error: "ユーザーが見つかりません" },
        { status: 404 }
      );
    }

    const row = result[0].values[0];
    const user = {
      id: row[0] as number,
      username: row[1] as string,
      password: row[2] as string,
      created_at: row[3] as string,
      account_number: (row[4] as string | null) ?? null,
    };

    // パスワードを検証（Pepper対応）
    let isPasswordValid = false;

    if (isPepperConfigured()) {
      isPasswordValid = await bcrypt.compare(
        addPepper(password),
        user.password
      );
    }

    // Pepper付きで失敗した場合、Pepperなしでも試す
    if (!isPasswordValid) {
      isPasswordValid = await bcrypt.compare(password, user.password);
    }

    if (!isPasswordValid) {
      return NextResponse.json(
        { error: "パスワードが正しくありません" },
        { status: 401 }
      );
    }

    // メールアドレスは本人の復号済みアドレスのみ返す（未設定・合成アドレスは null）
    const ownEmail = await getUserOwnEmail(userId);

    return NextResponse.json({
      valid: true,
      user: {
        username: user.username,
        email: ownEmail,
        created_at: user.created_at,
        accountNumber: user.account_number,
      },
    });
  } catch (error) {
    console.error("Password verification error:", error);
    return NextResponse.json(
      { error: "エラーが発生しました" },
      { status: 500 }
    );
  }
}
