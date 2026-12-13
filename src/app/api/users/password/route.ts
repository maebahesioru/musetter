import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import bcrypt from "bcryptjs";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { addPepper, isPepperConfigured } from "@/lib/crypto";
import { logAudit } from "@/lib/audit";
import { getClientIp } from "@/lib/middleware/auth";
import { checkRateLimit } from "@/lib/rateLimit";
import { deleteOtherUserSessions } from "@/lib/session";

export async function PATCH(request: NextRequest) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // 現在のパスワードの総当たり防止（アカウント単位。15分で10回まで）
    const rateLimit = checkRateLimit(`password-change:${authUser.userId}`, {
      windowMs: 15 * 60 * 1000,
      maxRequests: 10,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "試行回数が多すぎます。しばらく待ってから再試行してください" },
        { status: 429 }
      );
    }

    const { userId, currentPassword, newPassword, isSettingNewPassword } = await readJsonSafe(request);

    // 認証済みユーザーと一致するか確認
    if (!userId || Number(userId) !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    if (!newPassword) {
      return NextResponse.json({ error: "必須項目が不足しています" }, { status: 400 });
    }

    // パスワード強度チェック（強化版）
    const { validatePasswordRequirements } = await import("@/lib/passwordStrength");
    const passwordValidation = validatePasswordRequirements(newPassword);
    if (!passwordValidation.valid) {
      return NextResponse.json({ error: passwordValidation.errors[0] }, { status: 400 });
    }

    const db = await getDb();

    // ユーザーを取得
    const result = db.exec("SELECT id, password FROM users WHERE id = ?", [userId]);
    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
    }

    const storedPassword = result[0].values[0][1] as string | null;

    // OAuthユーザーの新規パスワード設定の場合
    if (isSettingNewPassword) {
      // パスワードが未設定であることを確認
      if (storedPassword && storedPassword !== "") {
        return NextResponse.json({ error: "既にパスワードが設定されています。現在のパスワードを入力してください。" }, { status: 400 });
      }
      // OAuthアカウントが紐づいているか確認
      const oauthResult = db.exec(
        "SELECT provider FROM oauth_accounts WHERE user_id = ? LIMIT 1",
        [userId]
      );
      if (oauthResult.length === 0 || oauthResult[0].values.length === 0) {
        return NextResponse.json({ error: "不正なリクエストです" }, { status: 400 });
      }
    } else {
      // 通常のパスワード変更
      if (!currentPassword) {
        return NextResponse.json({ error: "現在のパスワードを入力してください" }, { status: 400 });
      }

      // 現在のパスワードを検証（Pepper対応）
      let isValid = false;
      if (isPepperConfigured()) {
        isValid = await bcrypt.compare(addPepper(currentPassword), storedPassword || "");
      }
      if (!isValid) {
        isValid = await bcrypt.compare(currentPassword, storedPassword || "");
      }
      
      if (!isValid) {
        return NextResponse.json({ error: "現在のパスワードが正しくありません" }, { status: 400 });
      }
    }

    // 新しいパスワードをハッシュ化（Pepper付き）
    const passwordToHash = isPepperConfigured() ? addPepper(newPassword) : newPassword;
    const hashedPassword = await bcrypt.hash(passwordToHash, 12);

    // パスワードを更新
    db.run("UPDATE users SET password = ?, login_key_hash = NULL, login_key_issued_at = NULL WHERE id = ?", [hashedPassword, userId]);
    await saveDb();

    // パスワードを変更したら、今使っている端末以外のセッションをすべて失効させる。
    // 盗まれたリフレッシュトークンがパスワード変更後も生き残るのを防ぐ。
    const currentSessionId = Number(authUser.sid);
    let revokedSessions = 0;
    if (Number.isSafeInteger(currentSessionId) && currentSessionId > 0) {
      revokedSessions = await deleteOtherUserSessions(Number(userId), currentSessionId);
    }

    // 監査ログ
    await logAudit("PASSWORD_CHANGE", {
      userId,
      ipAddress: getClientIp(request),
      details: "Password changed successfully",
    });

    return NextResponse.json({ success: true, revokedSessions });
  } catch (error) {
    if (process.env.NODE_ENV === "production") {
      console.error("Password change error occurred");
    } else {
      console.error("Password change error:", error);
    }
    return NextResponse.json({ error: "パスワードの変更に失敗しました" }, { status: 500 });
  }
}
