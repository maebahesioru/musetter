import { logAudit } from "@/lib/audit";
import { strings } from "@/lib/json";
import { act, limit, need, one, run, saveDb, str } from "@/lib/open";
import { totpStep, unsealed } from "@/lib/totp";

export const POST = act(
  "2FA verify error:",
  (userId, { code }) => {
    limit(
      `2fa-verify:${userId}`,
      5,
      "検証試行回数が多すぎます。しばらく待ってから再試行してください。",
      900000,
    );
    need(str(code).length === 6, "6桁のコードを入力してください");
    const { totp_secret_temp, backup_codes_temp } = one(
      "SELECT totp_secret_temp, backup_codes_temp FROM users WHERE id = ?",
      userId,
    ) ?? {
      totp_secret_temp: null,
      backup_codes_temp: null,
    };
    need(totp_secret_temp, "2FAのセットアップを開始してください");
    need(totpStep(totp_secret_temp, str(code)) !== null, "コードが正しくありません");
    run(
      "UPDATE users SET totp_secret = totp_secret_temp, totp_enabled = 1, backup_codes = backup_codes_temp, totp_secret_temp = NULL, backup_codes_temp = NULL, totp_last_used_step = NULL WHERE id = ?",
      userId,
    );
    saveDb();
    logAudit("2FA_ENABLED", { userId, details: "2FA successfully enabled" });
    return {
      message: "2要素認証が有効になりました",
      backupCodes:
        backup_codes_temp &&
        strings(
          JSON.parse(
            backup_codes_temp.includes('"') ? backup_codes_temp : unsealed(backup_codes_temp),
          ),
        ),
    };
  },
  "2FAの有効化に失敗しました",
);
