import { NextResponse } from "next/server";

import { refreshSession, rotateSession, setAuth } from "@/lib/auth";
import { api, fail, need, val } from "@/lib/open";
import { isSuspendedUser } from "@/lib/privacy";

export const POST = api(
  "Token refresh error:",
  async (r) => {
    const bad = "無効なリフレッシュトークンです",
      p = await refreshSession(
        r,
        "セッションが期限切れです",
        "リフレッシュトークンがありません",
        bad,
      ),
      { userId: id, session = fail(bad, 401) } = p;
    need(
      !isSuspendedUser(id),
      "このアカウントは停止されています。管理者にお問い合わせください。",
      403,
    );
    const username = val("SELECT username FROM users WHERE id = ?", id) ?? p.username,
      t = (await rotateSession(session.id, id, username, p.token)) ?? fail(bad, 401);
    return setAuth(NextResponse.json({ accessToken: t.accessToken, user: { id, username } }), t);
  },
  "トークンの更新に失敗しました",
);
