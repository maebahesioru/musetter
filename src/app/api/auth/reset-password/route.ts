import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import { hashEmail } from "@/lib/crypto";
import { checkRateLimit } from "@/lib/rateLimit";
import crypto from "crypto";
import { getClientIp } from "@/lib/middleware/auth";
import { sendPasswordResetEmail, isMailConfigured } from "@/lib/email";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { deleteAllUserSessions } from "@/lib/session";
import { hashOpaqueToken } from "@/lib/tokenHash";

// パスワードリセットトークンを生成
export async function POST(request: NextRequest) {
  try {
    // レート制限（15分に3回まで）
    const clientIp = getClientIp(request);
    const rateLimit = checkRateLimit(`reset-password:${clientIp}`, { windowMs: 15 * 60 * 1000, maxRequests: 3 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "リクエストが多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const { email } = await readJsonSafe(request);

    if (typeof email !== "string" || !email) {
      return NextResponse.json({ error: "メールアドレスを入力してください" }, { status: 400 });
    }

    const db = await getDb();
    const emailHash = hashEmail(email);

    // 宛先メール単位の制限（IPを変えても同一宛先へ送り続けるメール爆撃・送信枠枯渇を防ぐ）
    const emailRateLimit = checkRateLimit("reset-password-email:" + emailHash, {
      windowMs: 60 * 60 * 1000,
      maxRequests: 3,
    });
    if (!emailRateLimit.allowed) {
      return NextResponse.json(
        { error: "このメールアドレスへの送信回数が上限に達しました。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    // ユーザーを検索（ハッシュまたは平文）
    // 未確認メールは所有が証明されていないため、リセット対象にしない。
    let result = db.exec("SELECT id, username FROM users WHERE email_hash = ? AND email_verified = 1", [emailHash]);
    if (result.length === 0 || result[0].values.length === 0) {
      result = db.exec("SELECT id, username FROM users WHERE email = ? AND email_verified = 1", [email]);
    }

    if (result.length === 0 || result[0].values.length === 0) {
      // セキュリティのため、ユーザーが存在しなくても成功を返す
      return NextResponse.json({ 
        message: "パスワードリセットのメールを送信しました" 
      });
    }

    const userId = result[0].values[0][0] as number;

    // リセットトークンを生成
    const resetToken = "pwr_" + crypto.randomBytes(32).toString("hex");
    const resetTokenExpiry = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1時間有効

    // トークンをDBに保存
    db.run(
      "UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE id = ?",
      [hashOpaqueToken(resetToken), resetTokenExpiry, userId]
    );

    await saveDb();

    // メール送信処理（セキュリティ上の理由からトークンはログに出力しない）
    const resetUrl = `${getSiteBaseUrl(request)}/i/flow/reset-password?token=${resetToken}`;
    if (isMailConfigured()) {
      const username = (result[0].values[0][1] as string) || "";
      const emailResult = await sendPasswordResetEmail(email, resetUrl, username);
      if (!emailResult.success) {
        console.error("Password reset email failed to send");
      }
    } else {
      console.warn("No mail transport configured (SMTP_USER/SMTP_PASS or RESEND_API_KEY); password reset email was not sent");
    }

    return NextResponse.json({ 
      message: "パスワードリセットのメールを送信しました"
      // セキュリティ上の理由からトークンはレスポンスに含めない
    });
  } catch (error) {
    if (process.env.NODE_ENV === "production") {
      console.error("Password reset (POST) error occurred");
    } else {
      console.error("Password reset (POST) error:", error);
    }
    return NextResponse.json({ error: "パスワードリセット中にエラーが発生しました" }, { status: 500 });
  }
}

// パスワードをリセット
export async function PUT(request: NextRequest) {
  try {
    // レート制限（トークンベースのリセットは15分に5回まで）
    const clientIp = getClientIp(request);
    const rateLimit = checkRateLimit(`reset-password-put:${clientIp}`, { windowMs: 15 * 60 * 1000, maxRequests: 5 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "リクエストが多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const { token, newPassword } = await readJsonSafe(request);

    if (typeof token !== "string" || typeof newPassword !== "string" || !token || !newPassword) {
      return NextResponse.json({ error: "必要な情報が不足しています" }, { status: 400 });
    }

    if (!token.startsWith("pwr_")) {
      return NextResponse.json({ error: "無効または期限切れのトークンです" }, { status: 400 });
    }

    // パスワード強度チェック（強化版）
    const { validatePasswordRequirements } = await import("@/lib/passwordStrength");
    const passwordValidation = validatePasswordRequirements(newPassword);
    if (!passwordValidation.valid) {
      return NextResponse.json({ error: passwordValidation.errors[0] }, { status: 400 });
    }

    const db = await getDb();
    const resetTokenHash = hashOpaqueToken(token);

    // トークンでユーザーを検索
    const result = db.exec(
      "SELECT id FROM users WHERE reset_token = ? AND datetime(reset_token_expiry) > datetime('now')",
      [resetTokenHash]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "無効または期限切れのトークンです" }, { status: 400 });
    }

    const userId = result[0].values[0][0] as number;

    // bcryptでパスワードをハッシュ化（Pepper付き）
    const bcrypt = await import("bcryptjs");
    const { addPepper, isPepperConfigured } = await import("@/lib/crypto");
    const passwordToHash = isPepperConfigured() ? addPepper(newPassword) : newPassword;
    const hashedPassword = await bcrypt.hash(passwordToHash, 12);

    // パスワード更新と同時にトークンを消費する。WHERE にトークン条件を残すことで、
    // 同一トークンの並行リクエストは片方だけが成功する（単一使用の保証）。
    db.run(
      "UPDATE users SET password = ?, reset_token = NULL, reset_token_expiry = NULL, login_key_hash = NULL, login_key_issued_at = NULL WHERE id = ? AND reset_token = ? AND datetime(reset_token_expiry) > datetime('now')",
      [hashedPassword, userId, resetTokenHash]
    );
    if (db.getRowsModified() === 0) {
      return NextResponse.json({ error: "無効または期限切れのトークンです" }, { status: 400 });
    }

    await saveDb();

    // パスワードリセット後は全セッションを失効させる（盗まれたトークンでの継続利用を防ぐ）
    await deleteAllUserSessions(userId);

    return NextResponse.json({ message: "パスワードを更新しました" });
  } catch (error) {
    if (process.env.NODE_ENV === "production") {
      console.error("Password reset (PUT) error occurred");
    } else {
      console.error("Password reset (PUT) error:", error);
    }
    return NextResponse.json({ error: "パスワードリセット中にエラーが発生しました" }, { status: 500 });
  }
}
