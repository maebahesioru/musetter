import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { verifyToken } from "@/lib/jwt";
import { getSessionByToken } from "@/lib/session";
import { parseDbDate } from "@/lib/utils/date";
import { verifySecondFactor } from "@/lib/twoFactor";
import { getDb, saveDb } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { checkRateLimit } from "@/lib/rateLimit";
import bcrypt from "bcryptjs";
import { getUserByIdForAuth } from "@/lib/models/user";

// 2FAを無効化
export async function POST(request: NextRequest) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    const refreshToken = request.cookies.get("refreshToken")?.value;
    if (!refreshToken) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const payload = await verifyToken(refreshToken);
    // refreshToken Cookie には access トークンが入り得るため、種別を検査する
    if (!payload || payload.type !== "refresh") {
      return NextResponse.json({ error: "無効なトークンです" }, { status: 401 });
    }

    // 失効済みセッションの refresh token では 2FA を無効化できないようにする。
    const session = await getSessionByToken(refreshToken);
    if (!session || Number(session.user_id) !== Number(payload.userId) || parseDbDate(session.expires_at) < new Date()) {
      return NextResponse.json({ error: "セッションが期限切れです" }, { status: 401 });
    }

    // レート制限（1時間に3回まで）
    const rateLimit = checkRateLimit(`2fa-disable:${payload.userId}`, { windowMs: 60 * 60 * 1000, maxRequests: 3 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "試行回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const { password, code } = await readJsonSafe(request);
    
    if (!password) {
      return NextResponse.json(
        { error: "パスワードを入力してください" },
        { status: 400 }
      );
    }

    // ユーザー情報を取得
    const user = await getUserByIdForAuth(payload.userId);
    if (!user) {
      return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
    }

    // パスワードを検証（Pepper対応）
    const { addPepper, isPepperConfigured } = await import("@/lib/crypto");
    let isPasswordValid = false;
    
    if (isPepperConfigured()) {
      isPasswordValid = await bcrypt.compare(addPepper(password), user.password);
    }
    // Pepper付きで失敗した場合、Pepperなしでも試す（移行期間用）
    if (!isPasswordValid) {
      isPasswordValid = await bcrypt.compare(password, user.password);
    }
    
    if (!isPasswordValid) {
      return NextResponse.json(
        { error: "パスワードが正しくありません" },
        { status: 400 }
      );
    }

    const db = await getDb();

    // 2FAが有効か確認
    const userResult = db.exec(
      "SELECT totp_secret, totp_enabled FROM users WHERE id = ?",
      [payload.userId]
    );

    if (userResult.length === 0 || userResult[0].values.length === 0) {
      return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
    }

    const totpEnabled = userResult[0].values[0][1] as number;

    if (!totpEnabled) {
      return NextResponse.json(
        { error: "2要素認証は有効ではありません" },
        { status: 400 }
      );
    }

    // 2FAコード（TOTP またはバックアップコード）を検証（必須）
    if (!code || typeof code !== "string" || !code.trim()) {
      return NextResponse.json(
        { error: "認証コードまたはバックアップコードを入力してください" },
        { status: 400 }
      );
    }

    const isValid = await verifySecondFactor(payload.userId, code);
    if (!isValid) {
      return NextResponse.json(
        { error: "コードが正しくありません" },
        { status: 400 }
      );
    }

    // 2FAを無効化
    db.run(
      `UPDATE users SET 
        totp_secret = NULL,
        totp_enabled = 0,
        backup_codes = NULL,
        totp_last_used_step = NULL,
        login_key_hash = NULL,
        login_key_issued_at = NULL
      WHERE id = ?`,
      [payload.userId]
    );
    await saveDb();

    const { getClientIp } = await import("@/lib/middleware/auth");
    await logAudit("2FA_DISABLED", {
      userId: payload.userId,
      ipAddress: getClientIp(request),
      details: "2FA disabled",
    });

    return NextResponse.json({
      message: "2要素認証が無効になりました",
    });
  } catch (error) {
    console.error("2FA disable error:", error);
    return NextResponse.json(
      { error: "2FAの無効化に失敗しました" },
      { status: 500 }
    );
  }
}
