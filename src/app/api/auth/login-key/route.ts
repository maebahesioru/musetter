import { NextResponse } from "next/server";

import {
  checkPassword,
  clientOf,
  issueLoginKey,
  login,
  userById,
  userByKey,
  userByName,
  userByNumber,
} from "@/lib/account";
import { logAudit } from "@/lib/audit";
import { act, api, fail, input, limit, need, quiet, str, type In, type Cols } from "@/lib/open";
import { hit } from "@/lib/rateLimit";
import { hashOpaqueToken } from "@/lib/tokenHash";

const fileOf = (
  { username, account_number }: Cols<"users", "username" | "account_number">,
  key: string,
) => [
  `musetter-login-key-${username}.txt`,
  `Musetter ログインキー
=====================

このファイルをログイン画面にアップロードすると、パスフレーズを入力せずにログインできます。
このファイルはパスフレーズと同じ扱いです。他人に渡したり、公開の場所に置いたりしないでください。

アカウント番号: ${account_number ?? ""}
ユーザー名: @${username}
ログインキー: ${key}

発行日時: ${new Date().toISOString()}

キーを作り直すには、パスフレーズでログインして 設定 → セキュリティ → ログインキー から再発行してください。
`,
];

export const POST = api(
  quiet("Login key signin error"),
  async (r) => {
    const client = clientOf(r),
      failed = (details: string, message: string, userId?: number) => {
        logAudit("USER_LOGIN_FAILED", { ...client, userId, details: "Login failed: " + details });
        return fail(message);
      };
    limit(
      `login-key:${client.ipAddress}`,
      20,
      "ログイン試行回数が多すぎます。しばらく待ってから再試行してください。",
      300000,
    );
    const b: In<"key" | "text" | "totpCode"> = await input(r),
      raw = typeof b.key === "string" ? b.key : str(b.text),
      key = raw.match(/SK1-[0-9A-F]{16,80}/i)?.[0].toUpperCase();
    if (key)
      return login(
        r,
        userByKey(hashOpaqueToken(key).slice(7)) ??
          failed(
            "unknown login key",
            "このログインキーは使えません（未発行か、有効期限切れ、または再発行で無効になっています）。アカウント番号とパスフレーズでログインしてから 設定 → セキュリティ で発行し直してください。",
          ),
        b,
        " (login key)",
      );
    const name = raw.match(/アカウント番号\s*[:：]\s*([A-Za-z0-9@._-]{3,40})/)?.[1],
      pass = raw.match(/パスフレーズ\s*[:：]\s*(\S+)/)?.[1];
    if (!name || !pass)
      return failed(
        "no login key in uploaded file",
        "このファイルにはログイン情報が入っていません。Musetter でダウンロードした .txt（musetter-login-key-… / musetter-account-…）を選んでください。",
      );
    const bare = name.replace(/^@/, ""),
      user = userByNumber(name) ?? userByName(bare);
    if (!(await checkPassword(pass, user?.password)) || !user) {
      const over = hit(
        user ? `login-key-uid:${user.id}` : `login-key-id:${bare.toLowerCase()}`,
        10,
        900000,
      );
      try {
        return failed(
          "legacy account file mismatch",
          "ファイル内のアカウント番号とパスフレーズが一致しません。控えファイルが古い場合は、アカウント番号とパスフレーズを直接入力してログインしてください。",
          user?.id,
        );
      } finally {
        need(
          !over,
          "このアカウントへのログイン試行が多すぎます。15分ほど待ってから再試行してください。",
          429,
        );
      }
    }
    return login(r, user, b, " (legacy)", " (login key)", () => {
      const loginKey = issueLoginKey(user.id),
        [loginKeyFileName, loginKeyFile] = fileOf(user, loginKey);
      return { legacyLogin: true, loginKey, loginKeyFileName, loginKeyFile };
    });
  },
  "認証処理中にエラーが発生しました",
);

export const PUT = act(
  "Login key issue error:",
  async (userId, b: In<"password">) => {
    limit(
      "login-key-issue:" + userId,
      5,
      "試行回数が多すぎます。しばらく待ってから再試行してください。",
      3600000,
    );
    const user = userById(userId),
      password = str(b.password),
      ask = (error: string) =>
        NextResponse.json({ error, requiresPassword: true }, { status: 400 });
    if (!password) return ask("ログインキーの発行には現在のパスフレーズが必要です");
    if (!(await checkPassword(password, user.password)))
      return ask("パスフレーズが正しくありません");
    const key = issueLoginKey(userId),
      [fileName, file] = fileOf(user, key);
    logAudit("USER_LOGIN", { userId, details: "Login key reissued" });
    return { data: { key, fileName, file } };
  },
  "ログインキーの発行中にエラーが発生しました",
);
