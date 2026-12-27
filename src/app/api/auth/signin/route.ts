import {
  checkPassword,
  clientOf,
  login,
  userByEmail,
  userByName,
  userByNumber,
} from "@/lib/account";
import { logAudit } from "@/lib/audit";
import { api, fail, input, limit, need, quiet, str, type In } from "@/lib/open";
import { hit } from "@/lib/rateLimit";

export const POST = api(
  quiet("Signin error"),
  async (r) => {
    const client = clientOf(r);
    limit(
      `signin:${client.ipAddress}`,
      20,
      "ログイン試行回数が多すぎます。しばらく待ってから再試行してください。",
      300000,
    );
    const b: In<"identifier" | "email" | "password" | "totpCode"> = await input(r),
      name = str(b.identifier).trim() || str(b.email).trim(),
      password = str(b.password);
    need(
      name && password,
      "アカウント番号（またはメールアドレス・ユーザー名）とパスワードを入力してください",
    );
    const user = userByNumber(name) ?? userByEmail(name) ?? userByName(name),
      ok = await checkPassword(password, user?.password);
    if (user && ok) return login(r, user, b);
    const over = user && hit(`signin-uid:${user.id}`, 10, 900000);
    logAudit("USER_LOGIN_FAILED", {
      ...client,
      userId: user?.id,
      details:
        "Login failed: " +
        (user ? "invalid password" : `user not found for ${name.slice(0, 3)}***`),
    });
    need(
      !over,
      "このアカウントへのログイン試行が多すぎます。15分ほど待ってから再試行してください。",
      429,
    );
    return fail("アカウント情報またはパスワードが正しくありません");
  },
  "認証処理中にエラーが発生しました",
);
