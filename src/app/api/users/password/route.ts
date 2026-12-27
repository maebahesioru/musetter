import { checkPassword, hashPassword } from "@/lib/account";
import { logAudit } from "@/lib/audit";
import { endSessions, getClientIp } from "@/lib/auth";
import {
  api,
  csrf,
  fail,
  input,
  limit,
  me,
  need,
  one,
  quiet,
  run,
  saveDb,
  val,
  must,
  str,
} from "@/lib/open";
import { passwordErrors } from "@/lib/passwordStrength";

export const PATCH = api(
  quiet("Password change error"),
  async (r) => {
    csrf(r);
    const { userId: u, sid } = await me(r);
    limit(
      `password-change:${u}`,
      10,
      "試行回数が多すぎます。しばらく待ってから再試行してください",
      900000,
    );
    const { userId, currentPassword, newPassword, isSettingNewPassword } = await input(r);
    need(userId && Number(userId) === u, "Unauthorized", 403);
    need(newPassword, "必須項目が不足しています");
    const [weak] = passwordErrors(str(newPassword));
    need(!weak, weak ?? "");
    const { password } =
      one("SELECT password FROM users WHERE id = ?", u) ?? fail("ユーザーが見つかりません", 404);
    if (isSettingNewPassword) {
      need(!password, "既にパスワードが設定されています。現在のパスワードを入力してください。");
      need(val("SELECT 1 FROM oauth_accounts WHERE user_id = ?", u), "不正なリクエストです");
    } else {
      need(currentPassword, "現在のパスワードを入力してください");
      need(
        await checkPassword(str(currentPassword), password || ""),
        "現在のパスワードが正しくありません",
      );
    }
    run(
      "UPDATE users SET password = ?, login_key_hash = NULL, login_key_issued_at = NULL WHERE id = ?",
      await hashPassword(str(newPassword)),
      u,
    );
    saveDb();
    const revokedSessions = must(
      "SELECT COUNT(*) FROM sessions WHERE user_id = ? AND id != ?",
      u,
      sid,
    );
    endSessions("user_id = ? AND id != ?", u, sid);
    logAudit("PASSWORD_CHANGE", {
      userId: u,
      ipAddress: getClientIp(r),
      details: "Password changed successfully",
    });
    return { success: true, revokedSessions };
  },
  "パスワードの変更に失敗しました",
);
