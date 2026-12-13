import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, badgesForUser } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser } from "@/lib/aiSerialize";
import { sanitizeContent, isValidDisplayName } from "@/lib/sanitize";

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const result = db.exec(`SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = ?`, [auth.userId]);
  const user = publicUser(result[0].values[0], result[0].columns);
  const counts = db.exec(
    `SELECT (SELECT COUNT(*) FROM follows WHERE follower_id = ?),
            (SELECT COUNT(*) FROM follows WHERE following_id = ?),
            (SELECT COUNT(*) FROM posts WHERE user_id = ? AND (is_published = 1 OR is_published IS NULL)),
            (SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0)`,
    [auth.userId, auth.userId, auth.userId, auth.userId]
  );
  const c = counts[0].values[0];
  return NextResponse.json({
    user, following_count: Number(c[0]), followers_count: Number(c[1]),
    posts_count: Number(c[2]), unread_notifications: Number(c[3]),
  });
}

// プロフィール更新（自分のMuseアカウントのみ）
export async function PATCH(request: NextRequest) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const updates: string[] = [];
  const params: (string | number | null)[] = [];
  const textField = (key: string, column: string, max: number) => {
    if (typeof body[key] === "string") {
      updates.push(`${column} = ?`);
      params.push(sanitizeContent(body[key] as string).slice(0, max) || null);
    }
  };
  if (typeof body.display_name === "string") {
    if (!isValidDisplayName(body.display_name)) return aiError("display_name が不正です", 400);
    updates.push("display_name = ?"); params.push(body.display_name.trim());
  }
  textField("bio", "bio", 500);
  textField("location", "location", 100);
  textField("website", "website", 200);
  for (const key of ["avatar_url", "header_url"] as const) {
    if (typeof body[key] === "string") {
      const url = (body[key] as string).trim();
      if (url && !/^https?:\/\//.test(url) && !url.startsWith("/")) return aiError(`${key} は http(s) URL にしてください`, 400);
      updates.push(`${key} = ?`); params.push(url || null);
    }
  }
  if (updates.length === 0) return aiError("更新する項目がありません", 400);
  const db = await getDb();
  db.run(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, [...params, auth.userId]);
  await saveDb();
  const result = db.exec(`SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = ?`, [auth.userId]);
  return NextResponse.json({ user: publicUser(result[0].values[0], result[0].columns), badges: badgesForUser({ is_verified: auth.isVerified ? 1 : 0, is_ai: 1, risk_label: auth.riskLabel, badge_label: auth.badgeLabel }) });
}
