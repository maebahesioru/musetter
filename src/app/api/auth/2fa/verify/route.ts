import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { verifyTOTP } from "@/lib/totp";
import { getDb, saveDb } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { checkRateLimit } from "@/lib/rateLimit";
import { verifyAccessToken } from "@/lib/middleware/auth";

// 2FAセットアップを完了（コードを検証して有効化）
export async function POST(request: NextRequest) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // アクセストークンで認証
    const payload = await verifyAccessToken(request);
    if (!payload) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // レート制限（15分に5回まで）
    const rateLimit = checkRateLimit(`2fa-verify:${payload.userId}`, { windowMs: 15 * 60 * 1000, maxRequests: 5 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "検証試行回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const { code } = await readJsonSafe(request);
    if (!code || typeof code !== "string" || code.length !== 6) {
      return NextResponse.json(
        { error: "6桁のコードを入力してください" },
        { status: 400 }
      );
    }

    const db = await getDb();

    // 一時シークレットを取得
    const userResult = db.exec(
      "SELECT totp_secret_temp, backup_codes_temp FROM users WHERE id = ?",
      [payload.userId]
    );

    if (userResult.length === 0 || userResult[0].values.length === 0) {
      return NextResponse.json(
        { error: "2FAのセットアップを開始してください" },
        { status: 400 }
      );
    }

    const tempSecret = userResult[0].values[0][0] as string;
    const backupCodesData = userResult[0].values[0][1] as string;

    if (!tempSecret) {
      return NextResponse.json(
        { error: "2FAのセットアップを開始してください" },
        { status: 400 }
      );
    }

    // 保存時に暗号化されたシークレットを復号して検証
    const { revealTotpSecret } = await import("@/lib/twoFactor");
    const isValid = await verifyTOTP(revealTotpSecret(tempSecret), code);
    if (!isValid) {
      return NextResponse.json(
        { error: "コードが正しくありません" },
        { status: 400 }
      );
    }

    // 2FAを有効化
    db.run(
      `UPDATE users SET 
        totp_secret = totp_secret_temp,
        totp_enabled = 1,
        backup_codes = backup_codes_temp,
        totp_secret_temp = NULL,
        backup_codes_temp = NULL,
        totp_last_used_step = NULL
      WHERE id = ?`,
      [payload.userId]
    );
    await saveDb();

    await logAudit("2FA_ENABLED", {
      userId: payload.userId,
      details: "2FA successfully enabled",
    });

    // バックアップコードを復号化して返す
    const { decrypt, isEncryptionConfigured } = await import("@/lib/crypto");
    let backupCodes: string[];
    try {
      if (isEncryptionConfigured() && backupCodesData.includes(":")) {
        backupCodes = JSON.parse(decrypt(backupCodesData));
      } else {
        backupCodes = JSON.parse(backupCodesData);
      }
    } catch {
      backupCodes = JSON.parse(backupCodesData);
    }

    return NextResponse.json({
      message: "2要素認証が有効になりました",
      backupCodes,
    });
  } catch (error) {
    console.error("2FA verify error:", error);
    return NextResponse.json(
      { error: "2FAの有効化に失敗しました" },
      { status: 500 }
    );
  }
}
