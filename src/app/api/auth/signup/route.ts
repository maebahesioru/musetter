import { randomBytes } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";

import {
  clientOf,
  createUser,
  hashPassword,
  issueLoginKey,
  normalizeAccountNumber,
  randomCode,
} from "@/lib/account";
import { issueSession, setAuth } from "@/lib/auth";
import { isMailConfigured, sendVerificationEmail } from "@/lib/email";
import { apiError, getDb, guard, input, limit, need, quiet, str, type In } from "@/lib/open";
import { passwordErrors } from "@/lib/passwordStrength";
import { isReservedPath } from "@/lib/reservedRoutes";
import { isValidDisplayName, isValidEmail, isValidUsername } from "@/lib/sanitize";
import { getSiteBaseUrl } from "@/lib/siteUrl";

export const POST = (r: NextRequest) =>
  guard(
    async () => {
      await getDb();
      const { ipAddress, userAgent } = clientOf(r),
        missing = "必須項目が入力されていません";
      limit(
        `signup:${ipAddress}`,
        5,
        "登録試行回数が多すぎます。しばらく待ってから再試行してください。",
        3600000,
      );
      const b: In<"username" | "displayName" | "birthDate" | "inviteCode" | "password" | "email"> =
          await input(r),
        { username, displayName, birthDate, inviteCode } = b;
      need(typeof username === "string" && typeof displayName === "string", missing);
      need(birthDate == null || typeof birthDate === "string", "生年月日の形式が正しくありません");
      need(
        inviteCode == null || typeof inviteCode === "string",
        "招待コードの形式が正しくありません",
      );
      const initialPassphrase = str(b.password) ? null : randomCode(16),
        password = initialPassphrase ?? str(b.password),
        email = str(b.email).trim();
      need(username && displayName, missing);
      need(
        isValidUsername(username),
        "ユーザー名は1〜20文字の英数字とアンダースコアのみ使用できます",
      );
      need(!isReservedPath(username), "このユーザー名は使用できません");
      need(!email || isValidEmail(email), "有効なメールアドレスを入力してください");
      need(isValidDisplayName(displayName), "表示名は1〜50文字で入力してください");
      const [weak] = initialPassphrase ? [] : passwordErrors(password);
      need(!weak, weak ?? "");
      const hash = await hashPassword(password),
        accountNumber = randomCode(12),
        token = email ? randomBytes(32).toString("hex") : null;
      const user = createUser(
          username,
          displayName,
          email || `acct_${normalizeAccountNumber(accountNumber).toLowerCase()}@musetter.local`,
          hash,
          token,
          birthDate,
          accountNumber,
        ),
        loginKey = issueLoginKey(user.id),
        rest = { accountNumber, initialPassphrase, loginKey },
        session = () => issueSession(user.id, user.username, ipAddress, userAgent);
      if (email && isMailConfigured()) {
        const sent = await sendVerificationEmail(
          email,
          `${getSiteBaseUrl(r)}/api/auth/verify?token=${token}`,
          username,
        );
        if (!sent.success) {
          console.error("Failed to send verification email:", sent.error);
          const { accessToken, ...t } = await session();
          return setAuth(
            NextResponse.json({
              data: { user, accessToken, ...rest },
              message:
                "登録が完了しました。ただし確認メールを送信できませんでした。" +
                (initialPassphrase
                  ? "パスフレーズは自動発行されました。この画面を閉じると再表示できません。"
                  : "アカウント番号は必ず控えてください。"),
              warning: "email_send_failed",
            }),
            t,
          );
        }
        console.log("Verification email sent successfully");
      } else if (email)
        console.warn("Verification email not sent: mail transport is not configured");
      if (inviteCode)
        console.warn(
          "Invite bonus skipped:",
          "招待ボーナスの受け取りにはメールアドレスの確認が必要です",
        );
      console.log("Signup success:", { userId: user.id });
      if (email)
        return {
          data: { user, ...rest },
          message: "登録が完了しました。メールアドレスの確認をお願いします。",
        };
      const t = await session();
      return setAuth(
        NextResponse.json({
          data: { user, accessToken: t.accessToken, ...rest },
          message:
            "登録が完了しました。" +
            (initialPassphrase
              ? "パスフレーズを自動発行しました。この画面を閉じると再表示できないので、必ず控えてください。"
              : "アカウント番号は必ず控えてください。"),
        }),
        t,
      );
    },
    apiError,
    (error) => {
      const message = error instanceof Error ? error.message : String(error);
      quiet("Signup error")(error);
      if (process.env.NODE_ENV !== "production") return apiError(message, 500);
      return message.includes("既に使用されています")
        ? apiError(message, 409)
        : apiError("登録処理中にエラーが発生しました", 500);
    },
  );
