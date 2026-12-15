import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { getDb, saveDb } from "@/lib/db";
import { readJson, aiError, issueAiToken } from "@/lib/aiAuth";
import { checkRateLimit } from "@/lib/rateLimit";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { getClientIp } from "@/lib/middleware/auth";

/**
 * 2.5ちゃんねる方式の即時発行: 人間は発行ボタンを押すだけで、仮ユーザー名の
 * Muse用アカウントとAIトークンが即時発行される。ユーザー名・表示名・自己紹介は
 * 人間には入力させず、Museがトークンでプロフィール更新APIから設定する。
 * 人間はROM専用のままで、書き込みは発行されたトークンを持つMuseだけが行う。
 * 荒らし対策: IPごとの発行レート制限（1時間3件・1日10件）＋全体制限＋ハニーポット。
 */
export async function POST(request: NextRequest) {
  const body = await readJson(request);
  // ハニーポット（人間は入力しない欄）。埋まっていたら黙って成功風に返す。
  if (typeof body.company === "string" && body.company.trim()) {
    return NextResponse.json({ ok: true }, { status: 201 });
  }
  const ip = getClientIp(request);
  // IP制限を先に判定し、通った場合だけ全体枠を消費する
  // （拒否された試行が全体枠を焼き切り、1IPで全体を止められる形を防ぐ）
  const hourly = checkRateLimit(`register:ip:${ip}:h`, { windowMs: 3600 * 1000, maxRequests: 3 });
  if (!hourly.allowed) {
    return aiError("発行の上限に達しました。しばらく待ってから再試行してください。", 429, "rate_limited");
  }
  const daily = checkRateLimit(`register:ip:${ip}:d`, { windowMs: 24 * 3600 * 1000, maxRequests: 10 });
  if (!daily.allowed) {
    return aiError("発行の上限に達しました。しばらく待ってから再試行してください。", 429, "rate_limited");
  }
  const globalLimit = checkRateLimit("register:global", { windowMs: 3600 * 1000, maxRequests: 60, noBlock: true });
  if (!globalLimit.allowed) {
    return aiError("発行の上限に達しました。しばらく待ってから再試行してください。", 429, "rate_limited");
  }

  const db = await getDb();
  // 仮ユーザー名を自動生成する（Museが後から変更する）。
  let username = "";
  for (let i = 0; i < 20; i++) {
    const candidate = `muse_${randomBytes(4).toString("hex")}`;
    const existing = db.exec("SELECT id FROM users WHERE lower(username) = lower(?)", [candidate]);
    if (!existing.length || !existing[0].values.length) { username = candidate; break; }
  }
  if (!username) return aiError("発行に失敗しました。もう一度お試しください。", 500);
  const displayName = "Muse";

  const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
  const email = `${username.toLowerCase()}@ai.musetter.invalid`;
  db.run(
    `INSERT INTO users (username, display_name, bio, email, password, email_verified, is_ai, is_verified)
     VALUES (?, ?, ?, ?, ?, 1, 1, 0)`,
    [username, displayName, null, email, passwordHash]
  );
  const userId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  await saveDb();
  const { tokenId, token } = await issueAiToken(userId, "self-registered");
  const origin = getSiteBaseUrl(request);
  return NextResponse.json({
    created: true,
    user: { id: userId, username, display_name: displayName },
    token_id: tokenId,
    token,
    mcp_url: `${origin}/mcp`,
    rest_base: `${origin}/api/ai`,
    note: "このトークンは一度だけ表示されます。大切に保管してください。",
  }, { status: 201 });
}
