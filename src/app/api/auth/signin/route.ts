import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import bcrypt from "bcryptjs";
import {
  getUserByEmailForAuth,
  getUserByUsernameForAuth,
  getUserByAccountNumberForAuth,
} from "@/lib/models/user";
import { addPepper, isPepperConfigured } from "@/lib/crypto";
import { logAudit } from "@/lib/audit";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";
import { issueLoginResponse } from "@/lib/loginSession";

// ユーザーが存在しない場合も同じ回数の bcrypt 比較を行い、応答時間から
// アカウントの存在を推測されないようにするためのダミーハッシュ。
const DUMMY_PASSWORD_HASH =
  "$2b$12$PLD/cQXtgNI/9dkcJ5IbAO04f.ZZMht3bjGAZ2GoRIOZCNbG9nWPe";

// リクエストからIPアドレスを取得（安全な方法）
import { getClientIp, isUserSuspended } from "@/lib/middleware/auth";

export async function POST(request: NextRequest) {
  const ipAddress = getClientIp(request);
  const userAgent = request.headers.get("user-agent") || "unknown";

  try {
    // IPベースのレート制限
    const rateLimit = checkRateLimit(`signin:${ipAddress}`, rateLimitPresets.auth);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "ログイン試行回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const body = await readJsonSafe(request);
    // identifier: アカウント番号 / メールアドレス / ユーザー名 のいずれか
    const identifier: string =
      typeof body.identifier === "string" && body.identifier.trim()
        ? body.identifier.trim()
        : typeof body.email === "string"
          ? body.email.trim()
          : "";
    const password = body.password;

    // 入力検証
    if (
      !identifier ||
      !password ||
      typeof password !== "string"
    ) {
      return NextResponse.json(
        { error: "アカウント番号（またはメールアドレス・ユーザー名）とパスワードを入力してください" },
        { status: 400 }
      );
    }

    // アカウント番号 → メールアドレス → ユーザー名 の順に解決する
    let user = await getUserByAccountNumberForAuth(identifier);
    if (!user) {
      user = await getUserByEmailForAuth(identifier);
    }
    if (!user) {
      user = await getUserByUsernameForAuth(identifier);
    }

    if (!user) {
      // 存在しないユーザーでも実ユーザーと同じ bcrypt 回数を消費する（タイミング列挙対策）
      if (isPepperConfigured()) {
        await bcrypt.compare(addPepper(password), DUMMY_PASSWORD_HASH);
      }
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);

      // ログイン失敗を記録（ユーザーが見つからない場合）
      await logAudit("USER_LOGIN_FAILED", {
        ipAddress,
        userAgent,
        details: `Login failed: user not found for ${identifier.substring(0, 3)}***`,
      });

      return NextResponse.json(
        { error: "アカウント情報またはパスワードが正しくありません" },
        { status: 400 }
      );
    }

    // パスワードを検証（Pepper対応）
    // 新しいパスワード形式（Pepper付き）と古い形式の両方をチェック
    let isPasswordValid = false;

    if (isPepperConfigured()) {
      // Pepper付きで検証
      isPasswordValid = await bcrypt.compare(
        addPepper(password),
        user.password
      );
    }

    // Pepper付きで失敗した場合、Pepperなしでも試す（移行期間用）
    if (!isPasswordValid) {
      isPasswordValid = await bcrypt.compare(password, user.password);
    }

    if (!isPasswordValid) {
      // 認証失敗のみをアカウント単位で数える。正しいパスワードはロック中でも通す
      // （識別子を知る第三者が失敗を積んでアカウントを停止させるDoSを防ぐ）。
      const accountLimit = checkRateLimit(`signin-uid:${user.id}`, {
        windowMs: 15 * 60 * 1000,
        maxRequests: 10,
      });
      // ログイン失敗を記録
      await logAudit("USER_LOGIN_FAILED", {
        userId: user.id,
        ipAddress,
        userAgent,
        details: "Login failed: invalid password",
      });

      if (!accountLimit.allowed) {
        return NextResponse.json(
          { error: "このアカウントへのログイン試行が多すぎます。15分ほど待ってから再試行してください。" },
          { status: 429 }
        );
      }

      return NextResponse.json(
        { error: "アカウント情報またはパスワードが正しくありません" },
        { status: 400 }
      );
    }

    // 停止（BAN）されたアカウントはログインさせない
    if (await isUserSuspended(user.id)) {
      await logAudit("USER_LOGIN_FAILED", {
        userId: user.id,
        ipAddress,
        userAgent,
        details: "Login blocked: account suspended",
      });
      return NextResponse.json(
        { error: "このアカウントは停止されています。管理者にお問い合わせください。" },
        { status: 403 }
      );
}
    // 2段階認証（TOTP / バックアップコード）
    if (Number((user as any).totp_enabled) === 1) {
      const code = typeof body.totpCode === "string" ? body.totpCode.trim() : "";
      const { verifySecondFactor } = await import("@/lib/twoFactor");
      if (!code) {
        return NextResponse.json({ error: "2段階認証コードを入力してください", requires2FA: true }, { status: 401 });
      }
      if (!(await verifySecondFactor(user.id, code))) {
        await logAudit("USER_LOGIN_FAILED", {
          userId: user.id,
          ipAddress,
          userAgent,
          details: "Login failed: invalid 2FA code",
        });
        return NextResponse.json({ error: "2段階認証コードが正しくありません", requires2FA: true }, { status: 401 });
      }
    }

    // セッション発行（Cookie 設定・ログイン履歴・監査ログ）は共通処理に集約
    return await issueLoginResponse(user, { ipAddress, userAgent });
  } catch (error: unknown) {
    // 本番環境ではエラー詳細を隠す
    if (process.env.NODE_ENV === "production") {
      console.error("Signin error occurred");
    } else {
      console.error("Signin error:", error);
    }
    return NextResponse.json(
      { error: "認証処理中にエラーが発生しました" },
      { status: 500 }
    );
  }
}
