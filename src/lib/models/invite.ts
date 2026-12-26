import { randomBytes } from "node:crypto";

import { fail, need, one, run, saveDb, tx, val } from "../db";
import { addCoins } from "./wallet";

export const inviteInfo = (u: number) => {
  const { invite_code, invited_count } =
    one("SELECT invite_code, invited_count FROM users WHERE id = ?", u) ??
    fail("ユーザーが見つかりません", 404);
  if (invite_code) return { invite_code, invited_count: invited_count || 0 };
  const code = randomBytes(4).toString("hex").toUpperCase();
  run("UPDATE users SET invite_code = ? WHERE id = ?", code, u);
  saveDb();
  return { invite_code: code, invited_count: invited_count || 0 };
};
export const applyInviteBonus = (code: string, u: number) => {
  need(code, "招待コードとユーザーIDが必要です");
  const { email_verified, invited_by } =
    one("SELECT email_verified, invited_by FROM users WHERE id = ?", u) ?? {};
  need(email_verified === 1, "招待ボーナスの受け取りにはメールアドレスの確認が必要です");
  const by =
    val("SELECT id FROM users WHERE invite_code = ? AND id != ?", code.toUpperCase(), u) ??
    fail("無効な招待コードです");
  need(invited_by === null, "招待コードは既に使用済みです");
  tx(() => {
    run("UPDATE users SET invited_by = ? WHERE id = ?", by, u);
    run("UPDATE users SET invited_count = COALESCE(invited_count, 0) + 1 WHERE id = ?", by);
    addCoins(by, 30, "invite_bonus", "友達招待ボーナス", undefined, undefined, true);
    addCoins(u, 30, "invite_bonus", "招待コード使用ボーナス", undefined, undefined, true);
  });
  saveDb();
  return 30;
};
