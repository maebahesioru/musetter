import { fail, need, val } from "@/lib/open";

import { send } from "../send";

export const POST = send(
  false,
  "Transfer error:",
  "送金の回数が多すぎます。しばらく待ってから再試行してください。",
  "送金先と金額は必須です",
  "金額は整数で指定してください",
  "このユーザーには送金できません",
  ({ receiverUsername: name }) => {
    const to = typeof name === "string" && name.trim().replace(/^@+/, "").slice(0, 50);
    need(to, "送金先が不正です");
    return [
      () =>
        val("SELECT id FROM users WHERE username = ?", to) ?? fail("ユーザーが見つかりません", 404),
    ];
  },
);
