import { randomBytes } from "node:crypto";

import { getClientIp } from "@/lib/auth";
import { hashEmail } from "@/lib/crypto";
import { isMailConfigured, sendVerificationEmail } from "@/lib/email";
import { api, input, limit, need, one, run, saveDb, str } from "@/lib/open";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { hashOpaqueToken } from "@/lib/tokenHash";

export const POST = api("Resend verification error:", async (r) => {
  const { email: raw } = await input(r),
    many = "再送信の上限に達しました。しばらく待ってから再試行してください。",
    email = str(raw).trim().toLowerCase();
  need(str(raw), "メールアドレスを入力してください");
  limit(`resend-ip:${getClientIp(r)}`, 10, many, 3600000);
  limit(`resend:${email}`, 3, many, 3600000);
  const user = one(
    "SELECT id, username, email_verified FROM users WHERE email_hash = ? OR LOWER(email) = LOWER(?)",
    hashEmail(email),
    email,
  );
  if (user && user.email_verified !== 1) {
    const token = randomBytes(32).toString("hex");
    run(
      "UPDATE users SET verification_token = ?, verification_token_expiry = datetime('now', '+24 hours') WHERE id = ?",
      hashOpaqueToken(token),
      user.id,
    );
    saveDb();
    if (isMailConfigured()) {
      const sent = await sendVerificationEmail(
        email,
        `${getSiteBaseUrl(r)}/api/auth/verify?token=${token}`,
        user.username,
      );
      if (!sent.success) console.error("Failed to send verification email:", sent.error);
    } else console.warn("Mail transport not configured; verification email was not sent");
  }
  return { message: "確認メールの再送信を受け付けました" };
});
