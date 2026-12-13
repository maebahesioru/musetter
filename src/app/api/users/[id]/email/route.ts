import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken, requireCSRF, getClientIp } from "@/lib/middleware/auth";
import { attachEmailToUser } from "@/lib/models/user";
import { isValidEmail } from "@/lib/sanitize";
import { addPepper, isPepperConfigured, hashEmail } from "@/lib/crypto";
import { checkRateLimit } from "@/lib/rateLimit";
import { sendVerificationEmail, isMailConfigured } from "@/lib/email";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { logAudit } from "@/lib/audit";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { hashOpaqueToken } from "@/lib/tokenHash";

// 既存アカウント（アカウント番号方式で作られたメール未設定のユーザー）に
// メールアドレスを後付けする。attachEmailToUser() はこれまでどこからも
// 呼ばれておらず、メールを持てないユーザーはパスワード再設定も
// メール確認も使えない状態だった。
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const userId = Number(id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return NextResponse.json({ error: "不正なユーザーIDです" }, { status: 400 });
    }
    if (authUser.userId !== userId) {
      return NextResponse.json({ error: "他のユーザーとして操作することはできません" }, { status: 403 });
    }

    const rateLimit = checkRateLimit(`email-attach:${userId}`, {
      windowMs: 60 * 60 * 1000,
      maxRequests: 5,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "変更の上限に達しました。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const body = await readJsonSafe(request);
    const rawEmail = body.email;
    const password = body.password;

    if (typeof rawEmail !== "string" || !rawEmail.trim()) {
      return NextResponse.json({ error: "メールアドレスを入力してください" }, { status: 400 });
    }
    const email = rawEmail.trim().toLowerCase();
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: "メールアドレスの形式が正しくありません" }, { status: 400 });
    }

    const db = await getDb();
    const userResult = db.exec("SELECT id, username, password FROM users WHERE id = ?", [userId]);
    if (userResult.length === 0 || userResult[0].values.length === 0) {
      return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
    }
    const username = userResult[0].values[0][1] as string;
    const storedPassword = (userResult[0].values[0][2] as string | null) ?? "";

    // パスワードを持つアカウントは現在のパスワードを要求する。
    // セッションが乗っ取られてもメール（＝再設定経路）を奪えないようにするため。
    if (storedPassword !== "") {
      if (typeof password !== "string" || !password) {
        return NextResponse.json({ error: "現在のパスワードを入力してください" }, { status: 400 });
      }
      let isValid = false;
      if (isPepperConfigured()) {
        isValid = await bcrypt.compare(addPepper(password), storedPassword);
      }
      if (!isValid) {
        isValid = await bcrypt.compare(password, storedPassword);
      }
      if (!isValid) {
        return NextResponse.json({ error: "パスワードが正しくありません" }, { status: 400 });
      }
    }

    // 宛先メール単位の制限。アカウントを量産すれば任意の第三者へ確認メールを
    // 送り続けられる（メール爆撃・送信枠の枯渇）ため、IP ではなく宛先で数える。
    const mailRateLimit = checkRateLimit(`verify-mail:${hashEmail(email)}`, {
      windowMs: 60 * 60 * 1000,
      maxRequests: 3,
    });
    if (!mailRateLimit.allowed) {
      return NextResponse.json(
        { error: "このメールアドレスへの送信回数が上限に達しました。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    try {
      await attachEmailToUser(userId, email);
    } catch (error) {
      if (error instanceof Error && error.message.includes("既に使用されています")) {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
      throw error;
    }

    // 確認トークンを発行して確認メールを送る
    const verificationToken = crypto.randomBytes(32).toString("hex");
    db.run("UPDATE users SET verification_token = ?, verification_token_expiry = datetime('now', '+24 hours') WHERE id = ?", [hashOpaqueToken(verificationToken), userId]);
    await saveDb();

    const baseUrl = getSiteBaseUrl(request);
    const verificationUrl = `${baseUrl}/api/auth/verify?token=${verificationToken}`;
    let verificationSent = false;
    if (isMailConfigured()) {
      const emailResult = await sendVerificationEmail(email, verificationUrl, username);
      verificationSent = emailResult.success;
      if (!emailResult.success) {
        console.error("Failed to send verification email:", emailResult.error);
      }
    } else {
      console.warn("Mail transport not configured; verification email was not sent");
    }

    await logAudit("USER_PROFILE_UPDATE", {
      userId,
      ipAddress: getClientIp(request),
      details: "Email address attached to account",
    });

    return NextResponse.json({ success: true, email, verificationSent });
  } catch (error) {
    console.error("Attach email error:", error);
    return NextResponse.json({ error: "メールアドレスの設定に失敗しました" }, { status: 500 });
  }
}
