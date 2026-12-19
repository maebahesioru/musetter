import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { getDb, saveDb } from "@/lib/db";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/middleware/auth";
import { logAudit } from "@/lib/audit";
import { hashEmail } from "@/lib/crypto";
import { sendRecoveryEmail, isMailConfigured } from "@/lib/email";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { getUserOwnEmail } from "@/lib/models/user";
import { deleteAllUserSessions } from "@/lib/session";
import { hashOpaqueToken } from "@/lib/tokenHash";

// 存在しないユーザーでも同じ回数の bcrypt 比較を行うためのダミーハッシュ
const DUMMY_PASSWORD_HASH =
  "$2b$12$PLD/cQXtgNI/9dkcJ5IbAO04f.ZZMht3bjGAZ2GoRIOZCNbG9nWPe";

// アカウント復旧リクエスト（2FAバックアップコード紛失時）
export async function POST(request: NextRequest) {
  try {
    const body = await readJsonSafe(request);
    const { email, password, action } = body;

    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      return NextResponse.json(
        { error: "メールアドレスとパスワードを入力してください" },
        { status: 400 }
      );
    }

    // IP単位のレート制限。メール単位の制限はパスワード失敗時のみ消費し、
    // 第三者が正しいパスワードでの復旧を妨害できないようにする。
    const ipRateLimit = checkRateLimit(`recovery-ip:${getClientIp(request)}`, rateLimitPresets.auth);
    if (!ipRateLimit.allowed) {
      return NextResponse.json(
        { error: "リクエストの上限に達しました。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const { addPepper, isPepperConfigured } = await import("@/lib/crypto");
    const db = await getDb();

    // ユーザーを検索
    const result = db.exec(
      "SELECT id, username, password, totp_enabled FROM users WHERE (email_hash = ? OR LOWER(email) = LOWER(?)) AND email_verified = 1",
      [hashEmail(email), email]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      // 列挙対策: 存在しないメールでも既存ユーザーと同じ回数の bcrypt 比較を行い、
      // 応答時間からアカウントの存在を推測されないようにする。
      if (isPepperConfigured()) {
        await bcrypt.compare(addPepper(password), DUMMY_PASSWORD_HASH);
      }
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
      return NextResponse.json(
        { error: "メールアドレスまたはパスワードが正しくありません" },
        { status: 400 }
      );
    }

    const user = {
      id: result[0].values[0][0] as number,
      username: result[0].values[0][1] as string,
      password: result[0].values[0][2] as string,
      totp_enabled: result[0].values[0][3] as number,
    };

    // パスワード検証
    let isPasswordValid = false;

    if (isPepperConfigured()) {
      isPasswordValid = await bcrypt.compare(addPepper(password), user.password);
    }
    if (!isPasswordValid) {
      isPasswordValid = await bcrypt.compare(password, user.password);
    }

    if (!isPasswordValid) {
      await logAudit("RECOVERY_FAILED", {
        userId: user.id,
        details: "Invalid password during recovery attempt",
      });
      const emailRateLimit = checkRateLimit(`recovery:${email.trim().toLowerCase()}`, {
        maxRequests: 3,
        windowMs: 60 * 60 * 1000,
      });
      if (!emailRateLimit.allowed) {
        return NextResponse.json(
          { error: "リクエストの上限に達しました。しばらく待ってから再試行してください。" },
          { status: 429 }
        );
      }
      return NextResponse.json(
        { error: "メールアドレスまたはパスワードが正しくありません" },
        { status: 400 }
      );
    }

    // 2FAが有効でない場合
    if (user.totp_enabled !== 1) {
      return NextResponse.json(
        { error: "このアカウントでは2要素認証が有効になっていません" },
        { status: 400 }
      );
    }

    if (action === "disable_2fa") {
      // 2FAを無効化（セキュリティ上、追加の確認が必要な場合がある）
      // 実際の運用では、本人確認のための追加ステップを設けることを推奨
      
      // 復旧トークンを生成
      const recoveryToken = "rcv_" + crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24時間有効

      db.run(
        "UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE id = ?",
        [hashOpaqueToken(recoveryToken), expiresAt.toISOString(), user.id]
      );
      await saveDb();

      await logAudit("RECOVERY_REQUESTED", {
        userId: user.id,
        details: "2FA recovery requested",
      });

      // セキュリティ: トークンはログに出力しない。本人の登録メールアドレスへ復旧リンクを送る
      const recipient = await getUserOwnEmail(user.id);
      const recoveryUrl = `${getSiteBaseUrl(request)}/i/flow/recovery?token=${recoveryToken}`;
      if (recipient && isMailConfigured()) {
        const mailResult = await sendRecoveryEmail(recipient, recoveryUrl, user.username);
        if (!mailResult.success) {
          console.error("Recovery email failed to send");
        }
      } else if (!recipient) {
        console.warn("Recovery requested but the account has no email address; no recovery email was sent");
      } else {
        console.warn("No mail transport configured (SMTP_USER/SMTP_PASS or RESEND_API_KEY); recovery email was not sent");
      }

      return NextResponse.json({
        message: "2段階認証の解除リンクを登録メールアドレスに送信しました。メールが届かない場合は管理者に連絡してください。",
      });
    }

    return NextResponse.json(
      { error: "無効なアクションです" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Recovery error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// 復旧トークンで2FAを無効化
export async function PUT(request: NextRequest) {
  try {
    const body = await readJsonSafe(request);
    const { token } = body;

    if (typeof token !== "string" || !token) {
      return NextResponse.json(
        { error: "復旧トークンが必要です" },
        { status: 400 }
      );
    }

    if (!token.startsWith("rcv_")) {
      return NextResponse.json(
        { error: "無効な復旧トークンです" },
        { status: 400 }
      );
    }

    const db = await getDb();

    // トークンを検証
    const result = db.exec(
      "SELECT id, username, reset_token_expiry FROM users WHERE reset_token = ?",
      [hashOpaqueToken(token)]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json(
        { error: "無効な復旧トークンです" },
        { status: 400 }
      );
    }

    const user = {
      id: result[0].values[0][0] as number,
      username: result[0].values[0][1] as string,
      expiry: result[0].values[0][2] as string,
    };

    // トークンの有効期限を確認
    if (new Date(user.expiry) < new Date()) {
      return NextResponse.json(
        { error: "復旧トークンの有効期限が切れています" },
        { status: 400 }
      );
    }

    // 2FAを無効化
    db.run(
      `UPDATE users SET 
        totp_enabled = 0, 
        totp_secret = NULL, 
        backup_codes = NULL,
        totp_last_used_step = NULL,
        reset_token = NULL,
        reset_token_expiry = NULL,
        login_key_hash = NULL,
        login_key_issued_at = NULL
      WHERE id = ?`,
      [user.id]
    );
    await saveDb();

    // 2FA 無効化後は全セッションを失効させる（既存のログイン状態を破棄）
    await deleteAllUserSessions(user.id);

    await logAudit("RECOVERY_COMPLETED", {
      userId: user.id,
      details: "2FA disabled via recovery",
    });

    return NextResponse.json({
      message: "2要素認証を無効化しました。再度ログインしてください。",
    });
  } catch (error) {
    console.error("Recovery completion error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
