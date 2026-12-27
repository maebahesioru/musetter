import { checkPassword, userById } from "@/lib/account";
import { logAudit } from "@/lib/audit";
import { act, limit, need, run, saveDb, str } from "@/lib/open";
import { generateBackupCodes, generateSecret, protectTotpSecret, sealed } from "@/lib/totp";

export const POST = act(
  "2FA setup error:",
  async (userId, { password }) => {
    limit(
      `2fa-setup:${userId}`,
      5,
      "セットアップ試行回数が多すぎます。しばらく待ってから再試行してください。",
      3600000,
    );
    need(str(password), "パスワードを入力してください");
    const user = userById(userId);
    need(await checkPassword(str(password), user.password), "パスワードが正しくありません");
    need(user.totp_enabled !== 1, "2要素認証は既に有効です");
    const secret = generateSecret(),
      backupCodes = generateBackupCodes(),
      codes = sealed(JSON.stringify(backupCodes));
    run(
      "UPDATE users SET totp_secret_temp = ?, backup_codes_temp = ? WHERE id = ?",
      protectTotpSecret(secret),
      codes,
      userId,
    );
    saveDb();
    logAudit("2FA_SETUP_STARTED", { userId, details: "2FA setup initiated" });
    return {
      secret,
      otpAuthUri: `otpauth://totp/HikakinMania%20SNS:${encodeURIComponent(user.username)}?secret=${secret}&issuer=HikakinMania%20SNS&algorithm=SHA1&digits=6&period=30`,
      backupCodes,
    };
  },
  "2FAのセットアップに失敗しました",
);
