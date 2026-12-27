import { randomBytes } from "node:crypto";

import { checkPassword, getUserOwnEmail } from "@/lib/account";
import { logAudit } from "@/lib/audit";
import { endSessions, getClientIp } from "@/lib/auth";
import { hashEmail } from "@/lib/crypto";
import { isMailConfigured, sendRecoveryEmail } from "@/lib/email";
import { api, fail, input, limit, need, one, run, saveDb, str, type In } from "@/lib/open";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { hashOpaqueToken } from "@/lib/tokenHash";

const MANY = "リクエストの上限に達しました。しばらく待ってから再試行してください。",
  BAD = "メールアドレスまたはパスワードが正しくありません";

export const POST = api("Recovery error:", async (r) => {
  const b: In<"email" | "password" | "action"> = await input(r),
    email = str(b.email),
    password = str(b.password);
  need(email && password, "メールアドレスとパスワードを入力してください");
  limit(`recovery-ip:${getClientIp(r)}`, 20, MANY, 300000);
  const user = one(
      "SELECT id, username, password, totp_enabled FROM users WHERE (email_hash = ? OR LOWER(email) = LOWER(?)) AND email_verified = 1",
      hashEmail(email),
      email,
    ),
    ok = await checkPassword(password, user?.password);
  if (!user) return fail(BAD);
  const userId = user.id;
  if (!ok) {
    logAudit("RECOVERY_FAILED", { userId, details: "Invalid password during recovery attempt" });
    limit(`recovery:${email.trim().toLowerCase()}`, 3, MANY, 3600000);
    fail(BAD);
  }
  need(user.totp_enabled === 1, "このアカウントでは2要素認証が有効になっていません");
  need(b.action === "disable_2fa", "無効なアクションです");
  const token = "rcv_" + randomBytes(32).toString("hex");
  run(
    "UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE id = ?",
    hashOpaqueToken(token),
    new Date(Date.now() + 86400000).toISOString(),
    userId,
  );
  saveDb();
  logAudit("RECOVERY_REQUESTED", { userId, details: "2FA recovery requested" });
  const to = getUserOwnEmail(userId);
  if (to && isMailConfigured()) {
    if (
      !(
        await sendRecoveryEmail(
          to,
          `${getSiteBaseUrl(r)}/i/flow/recovery?token=${token}`,
          user.username,
        )
      ).success
    )
      console.error("Recovery email failed to send");
  } else
    console.warn(
      to
        ? "No mail transport configured (SMTP_USER/SMTP_PASS or RESEND_API_KEY); recovery email was not sent"
        : "Recovery requested but the account has no email address; no recovery email was sent",
    );
  return {
    message:
      "2段階認証の解除リンクを登録メールアドレスに送信しました。メールが届かない場合は管理者に連絡してください。",
  };
});

export const PUT = api("Recovery completion error:", async (r) => {
  const { token: given }: In<"token"> = await input(r),
    token = str(given);
  need(token, "復旧トークンが必要です");
  const user =
      (token.startsWith("rcv_") &&
        one(
          "SELECT id, reset_token_expiry FROM users WHERE reset_token = ?",
          hashOpaqueToken(token),
        )) ||
      fail("無効な復旧トークンです"),
    userId = user.id;
  need(
    !(new Date(user.reset_token_expiry ?? 0) < new Date()),
    "復旧トークンの有効期限が切れています",
  );
  run(
    "UPDATE users SET totp_enabled = 0, totp_secret = NULL, backup_codes = NULL, totp_last_used_step = NULL, reset_token = NULL, reset_token_expiry = NULL, login_key_hash = NULL, login_key_issued_at = NULL WHERE id = ?",
    userId,
  );
  endSessions("user_id = ?", userId);
  logAudit("RECOVERY_COMPLETED", { userId, details: "2FA disabled via recovery" });
  return { message: "2要素認証を無効化しました。再度ログインしてください。" };
});
