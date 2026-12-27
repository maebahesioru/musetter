import { randomBytes } from "node:crypto";

import { attachEmailToUser, checkPassword } from "@/lib/account";
import { logAudit } from "@/lib/audit";
import { getClientIp } from "@/lib/auth";
import { hashEmail } from "@/lib/crypto";
import { isMailConfigured, sendVerificationEmail } from "@/lib/email";
import { act, fail, limit, need, one, run, saveDb, str, type In, isId } from "@/lib/open";
import { isValidEmail } from "@/lib/sanitize";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { hashOpaqueToken } from "@/lib/tokenHash";

export const POST = act(
  "Attach email error:",
  async (u, b: In<"email" | "password">, { r, p }) => {
    const id = Number(p.id),
      email = str(b.email).trim().toLowerCase(),
      password = str(b.password);
    need(isId(id), "不正なユーザーIDです");
    need(u === id, "他のユーザーとして操作することはできません", 403);
    limit(
      `email-attach:${u}`,
      5,
      "変更の上限に達しました。しばらく待ってから再試行してください。",
      3600000,
    );
    need(email, "メールアドレスを入力してください");
    need(isValidEmail(email), "メールアドレスの形式が正しくありません");
    const { username, password: stored } =
      one("SELECT username, password FROM users WHERE id = ?", u) ??
      fail("ユーザーが見つかりません", 404);
    if (stored) {
      need(password, "現在のパスワードを入力してください");
      need(await checkPassword(password, stored), "パスワードが正しくありません");
    }
    limit(
      `verify-mail:${hashEmail(email)}`,
      3,
      "このメールアドレスへの送信回数が上限に達しました。しばらく待ってから再試行してください。",
      3600000,
    );
    try {
      attachEmailToUser(u, email);
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      need(!message.includes("既に使用されています"), message, 409);
      throw e;
    }
    const token = randomBytes(32).toString("hex");
    run(
      "UPDATE users SET verification_token = ?, verification_token_expiry = datetime('now', '+24 hours') WHERE id = ?",
      hashOpaqueToken(token),
      u,
    );
    saveDb();
    let verificationSent = false;
    if (isMailConfigured()) {
      const sent = await sendVerificationEmail(
        email,
        `${getSiteBaseUrl(r)}/api/auth/verify?token=${token}`,
        username,
      );
      verificationSent = sent.success;
      if (!sent.success) console.error("Failed to send verification email:", sent.error);
    } else console.warn("Mail transport not configured; verification email was not sent");
    logAudit("USER_PROFILE_UPDATE", {
      userId: u,
      ipAddress: getClientIp(r),
      details: "Email address attached to account",
    });
    return { success: true, email, verificationSent };
  },
  "メールアドレスの設定に失敗しました",
);
