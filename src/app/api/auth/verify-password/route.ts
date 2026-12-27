import { checkPassword, getUserOwnEmail } from "@/lib/account";
import { act, fail, limit, need, one, str } from "@/lib/open";

export const POST = act(
  "Password verification error:",
  async (u, { password }) => {
    limit(
      `verify-password:${u}`,
      10,
      "試行回数が多すぎます。しばらく待ってから再試行してください",
      900000,
    );
    need(str(password), "パスワードが必要です");
    const user =
      one("SELECT username, password, created_at, account_number FROM users WHERE id = ?", u) ??
      fail("ユーザーが見つかりません", 404);
    need(await checkPassword(str(password), user.password), "パスワードが正しくありません", 401);
    return {
      valid: true,
      user: {
        username: user.username,
        email: getUserOwnEmail(u),
        created_at: user.created_at,
        accountNumber: user.account_number,
      },
    };
  },
  "エラーが発生しました",
);
