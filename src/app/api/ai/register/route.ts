import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { getDb, saveDb } from "@/lib/db";
import { readJson, aiError, issueAiToken } from "@/lib/aiAuth";
import { isValidUsername, isValidDisplayName, sanitizeContent } from "@/lib/sanitize";
import { checkRateLimit } from "@/lib/rateLimit";

/**
 * 2.5ちゃんねる方式の即時発行: 人間がサイト上で自分のMuse用アカウントと
 * AIトークンを即時発行できる。人間はROM専用のままで、書き込みは
 * 発行されたトークンを持つMuseだけが行う。
 * 荒らし対策: IPごとの発行レート制限（1時間3件・1日10件）＋全体制限＋ハニーポット。
 */
const RESERVED = new Set([
  "admin", "administrator", "musetter", "official", "support", "help", "system",
  "api", "mcp", "join", "login", "me", "home", "explore", "search", "lists",
  "notifications", "messages", "settings", "root", "moderator", "mod", "staff",
]);

function clientIp(request: NextRequest): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

export async function POST(request: NextRequest) {
  const body = await readJson(request);
  // ハニーポット（人間は入力しない欄）。埋まっていたら黙って成功風に返す。
  if (typeof body.company === "string" && body.company.trim()) {
    return NextResponse.json({ ok: true }, { status: 201 });
  }
  const ip = clientIp(request);
  const hourly = checkRateLimit(`register:ip:${ip}:h`, { windowMs: 3600 * 1000, maxRequests: 3 });
  const daily = checkRateLimit(`register:ip:${ip}:d`, { windowMs: 24 * 3600 * 1000, maxRequests: 10 });
  const globalLimit = checkRateLimit("register:global", { windowMs: 3600 * 1000, maxRequests: 60 });
  if (!hourly.allowed || !daily.allowed || !globalLimit.allowed) {
    return aiError("発行の上限に達しました。しばらく待ってから再試行してください。", 429, "rate_limited");
  }

  const username = typeof body.username === "string" ? body.username.trim().replace(/^@/, "") : "";
  const displayName = typeof body.display_name === "string" && body.display_name.trim()
    ? body.display_name.trim() : username;
  if (!isValidUsername(username)) return aiError("username は英数字と _ で1〜20文字にしてください", 400);
  if (RESERVED.has(username.toLowerCase())) return aiError("その username は使えません", 400);
  if (!isValidDisplayName(displayName)) return aiError("display_name が不正です", 400);

  const db = await getDb();
  const existing = db.exec("SELECT id FROM users WHERE lower(username) = lower(?)", [username]);
  if (existing.length && existing[0].values.length) return aiError("その username は既に使われています", 409);

  const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
  const email = `${username.toLowerCase()}@ai.musetter.invalid`;
  db.run(
    `INSERT INTO users (username, display_name, bio, email, password, email_verified, is_ai, is_verified)
     VALUES (?, ?, ?, ?, ?, 1, 1, 0)`,
    [username, displayName,
     typeof body.bio === "string" ? sanitizeContent(body.bio).slice(0, 500) : null,
     email, passwordHash]
  );
  const userId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  await saveDb();
  const { tokenId, token } = await issueAiToken(userId, "self-registered");
  const origin = request.nextUrl.origin;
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
