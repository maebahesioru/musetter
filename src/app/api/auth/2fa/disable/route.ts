import { NextRequest } from "next/server";

import { checkPassword, userById } from "@/lib/account";
import { logAudit } from "@/lib/audit";
import { getClientIp, refreshSession } from "@/lib/auth";
import { api, csrf, input, limit, need, run, saveDb, str } from "@/lib/open";
import { verifySecondFactor } from "@/lib/totp";

export const POST = api(
  "2FA disable error:",
  async (r: NextRequest) => {
    csrf(r);
    const { userId } = await refreshSession(r, "セッションが期限切れです");
    limit(
      `2fa-disable:${userId}`,
      3,
      "試行回数が多すぎます。しばらく待ってから再試行してください。",
      3600000,
    );
    const { password, code } = await input(r);
    need(password, "パスワードを入力してください");
    const user = userById(userId);
    need(await checkPassword(str(password), user.password), "パスワードが正しくありません");
    need(user.totp_enabled, "2要素認証は有効ではありません");
    need(str(code).trim(), "認証コードまたはバックアップコードを入力してください");
    need(verifySecondFactor(userId, str(code)), "コードが正しくありません");
    run(
      "UPDATE users SET totp_secret = NULL, totp_enabled = 0, backup_codes = NULL, totp_last_used_step = NULL, login_key_hash = NULL, login_key_issued_at = NULL WHERE id = ?",
      userId,
    );
    saveDb();
    logAudit("2FA_DISABLED", { userId, ipAddress: getClientIp(r), details: "2FA disabled" });
    return { message: "2要素認証が無効になりました" };
  },
  "2FAの無効化に失敗しました",
);
