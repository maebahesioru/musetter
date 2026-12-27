import { randomBytes } from "node:crypto";

import { NextRequest } from "next/server";

import { hashPassword } from "@/lib/account";
import { endSessions, getClientIp } from "@/lib/auth";
import { hashEmail } from "@/lib/crypto";
import { isMailConfigured, sendPasswordResetEmail } from "@/lib/email";
import {
  api,
  fail,
  input,
  limit,
  need,
  one,
  quiet,
  run,
  saveDb,
  str,
  val,
  type In,
} from "@/lib/open";
import { passwordErrors } from "@/lib/passwordStrength";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { hashOpaqueToken } from "@/lib/tokenHash";

const route = (method: string, key: string, max: number, f: (r: NextRequest) => unknown) =>
  api(
    quiet(`Password reset (${method}) error`),
    (r) => {
      limit(
        `${key}:${getClientIp(r)}`,
        max,
        "リクエストが多すぎます。しばらく待ってから再試行してください。",
        900000,
      );
      return f(r);
    },
    "パスワードリセット中にエラーが発生しました",
  );

export const POST = route("POST", "reset-password", 3, async (r) => {
  const { email: given }: In<"email"> = await input(r),
    email = str(given);
  need(email, "メールアドレスを入力してください");
  const hash = hashEmail(email),
    find = (k: string, v: string) =>
      one(`SELECT id, username FROM users WHERE ${k} = ? AND email_verified = 1`, v);
  limit(
    "reset-password-email:" + hash,
    3,
    "このメールアドレスへの送信回数が上限に達しました。しばらく待ってから再試行してください。",
    3600000,
  );
  const user = find("email_hash", hash) ?? find("email", email);
  if (user) {
    const token = "pwr_" + randomBytes(32).toString("hex");
    run(
      "UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE id = ?",
      hashOpaqueToken(token),
      new Date(Date.now() + 3600000).toISOString(),
      user.id,
    );
    saveDb();
    if (!isMailConfigured())
      console.warn(
        "No mail transport configured (SMTP_USER/SMTP_PASS or RESEND_API_KEY); password reset email was not sent",
      );
    else if (
      !(
        await sendPasswordResetEmail(
          email,
          `${getSiteBaseUrl(r)}/i/flow/reset-password?token=${token}`,
          user.username || "",
        )
      ).success
    )
      console.error("Password reset email failed to send");
  }
  return { message: "パスワードリセットのメールを送信しました" };
});

export const PUT = route("PUT", "reset-password-put", 5, async (r) => {
  const b: In<"token" | "newPassword"> = await input(r),
    token = str(b.token),
    password = str(b.newPassword),
    bad = "無効または期限切れのトークンです";
  need(token && password, "必要な情報が不足しています");
  need(token.startsWith("pwr_"), bad);
  const [weak] = passwordErrors(password),
    valid = "reset_token = ? AND datetime(reset_token_expiry) > datetime('now')",
    hash = hashOpaqueToken(token);
  need(!weak, weak ?? "");
  const id = val(`SELECT id FROM users WHERE ${valid}`, hash) ?? fail(bad),
    hashed = await hashPassword(password);
  need(
    val(
      `UPDATE users SET password = ?, reset_token = NULL, reset_token_expiry = NULL, login_key_hash = NULL, login_key_issued_at = NULL WHERE id = ? AND ${valid} RETURNING id`,
      hashed,
      id,
      hash,
    ),
    bad,
  );
  endSessions("user_id = ?", id);
  return { message: "パスワードを更新しました" };
});
