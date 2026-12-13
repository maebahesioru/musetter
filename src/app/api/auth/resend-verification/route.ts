import { NextRequest, NextResponse } from "next/server";
import { getSiteBaseUrl } from '@/lib/siteUrl';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import crypto from "crypto";
import { getDb, saveDb } from "@/lib/db";
import { sendVerificationEmail, isMailConfigured } from "@/lib/email";
import { checkRateLimit } from "@/lib/rateLimit";
import { hashEmail } from "@/lib/crypto";
import { hashOpaqueToken } from "@/lib/tokenHash";
import { getClientIp } from "@/lib/middleware/auth";

export async function POST(request: NextRequest) {
  try {
    const body = await readJsonSafe(request);
    const { email } = body;

    if (!email || typeof email !== "string") {
      return NextResponse.json(
        { error: "メールアドレスを入力してください" },
        { status: 400 }
      );
    }

    const normalizedEmail = email.trim().toLowerCase();

    // IP単位の上限。メール表記の揺れによる制限回避と大量送信を防ぐ
    const ipRateLimit = checkRateLimit(`resend-ip:${getClientIp(request)}`, {
      maxRequests: 10,
      windowMs: 60 * 60 * 1000,
    });
    if (!ipRateLimit.allowed) {
      return NextResponse.json(
        { error: "再送信の上限に達しました。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    // レート制限（1時間に3回まで、メールアドレスは正規化して数える）
    const rateLimit = checkRateLimit(`resend:${normalizedEmail}`, {
      maxRequests: 3,
      windowMs: 60 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "再送信の上限に達しました。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const db = await getDb();

    // ユーザーを検索
    const result = db.exec(
      "SELECT id, username, email_verified FROM users WHERE email_hash = ? OR LOWER(email) = LOWER(?)",
      [hashEmail(normalizedEmail), normalizedEmail]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      // セキュリティのため、ユーザーが存在しない場合も成功を返す
      return NextResponse.json({
        message: "確認メールの再送信を受け付けました",
      });
    }

    const user = {
      id: result[0].values[0][0] as number,
      username: result[0].values[0][1] as string,
      email_verified: result[0].values[0][2] as number,
    };

    // 既に確認済みの場合
    if (user.email_verified === 1) {
      // 列挙対策: 確認済みでも未確認と同じ応答を返す
      return NextResponse.json({
        message: "確認メールの再送信を受け付けました",
      });
    }

    // 新しい確認トークンを生成
    const verificationToken = crypto.randomBytes(32).toString("hex");

    // トークンを更新
    db.run("UPDATE users SET verification_token = ?, verification_token_expiry = datetime('now', '+24 hours') WHERE id = ?", [
      hashOpaqueToken(verificationToken),
      user.id,
    ]);
    await saveDb();

    // 確認URLを生成（環境変数のベースURLを優先）
    const baseUrl = getSiteBaseUrl(request);
    const verificationUrl = `${baseUrl}/api/auth/verify?token=${verificationToken}`;

    // メール送信
    if (isMailConfigured()) {
      const emailResult = await sendVerificationEmail(normalizedEmail, verificationUrl, user.username);
      if (!emailResult.success) {
        console.error("Failed to send verification email:", emailResult.error);
      }
    }

    if (!isMailConfigured()) {
      console.warn("Mail transport not configured; verification email was not sent");
    }

    return NextResponse.json({
      message: "確認メールの再送信を受け付けました",
    });
  } catch (error) {
    console.error("Resend verification error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
