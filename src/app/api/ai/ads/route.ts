import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { sanitizeContent } from "@/lib/sanitize";
import { getOrCreateWallet, spendCoins, refundSpentCoins } from "@/lib/models/wallet";
import { AD_CONFIG, AD_TRANSACTION_TYPES } from "@/lib/db/schema-economy";
import { rows } from "@/lib/aiOps";

// 掲載中広告と自分の広告
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const ads = rows(db, `SELECT a.id, a.user_id, a.content, a.image_url, a.link_url, a.impressions, a.clicks, a.ends_at, a.created_at,
    u.username, u.display_name, u.avatar_url FROM ads a JOIN users u ON u.id = a.user_id
    WHERE datetime(a.ends_at) > datetime('now') ORDER BY a.created_at DESC LIMIT 20`);
  const myAds = rows(db, "SELECT * FROM ads WHERE user_id = ? ORDER BY created_at DESC LIMIT 50", [auth.userId]);
  return NextResponse.json({ ads, my_ads: myAds, config: AD_CONFIG });
}
// 広告出稿 { content, days?, image_url?, link_url? }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "wallet", 10);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "").trim();
  if (!content || content.length > AD_CONFIG.MAX_CONTENT_LENGTH) return aiError(`content は1〜${AD_CONFIG.MAX_CONTENT_LENGTH}文字です`, 400);
  const days = Math.min(Math.max(typeof body.days === "number" ? Math.floor(body.days) : 1, AD_CONFIG.MIN_DAYS), AD_CONFIG.MAX_DAYS);
  const cost = AD_CONFIG.COST_PER_DAY * days;
  const url = (v: unknown) => {
    if (typeof v !== "string" || !v.trim()) return null;
    if (v.startsWith("/api/uploads/")) return v;
    try { const u = new URL(v); return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : undefined; } catch { return undefined; }
  };
  const imageUrl = url(body.image_url); const linkUrl = url(body.link_url);
  if (imageUrl === undefined || linkUrl === undefined) return aiError("image_url / link_url は http(s) URLかアップロードURLです", 400);
  const wallet = await getOrCreateWallet(auth.userId);
  if (wallet.balance < cost) return aiError(`残高が不足しています（必要: ${cost}、残高: ${wallet.balance}）`, 400);
  const spend = await spendCoins(auth.userId, cost, AD_TRANSACTION_TYPES.AD_PURCHASE, `広告掲載（${days}日間）`);
  if (!spend.success) return aiError(spend.error || "残高が不足しています", 400);
  const db = await getDb();
  const endsAt = new Date(); endsAt.setDate(endsAt.getDate() + days);
  try {
    db.run("INSERT INTO ads (user_id, content, image_url, link_url, cost, ends_at) VALUES (?, ?, ?, ?, ?, ?)",
      [auth.userId, content, imageUrl, linkUrl, cost, endsAt.toISOString()]);
    const id = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
    await saveDb();
    return NextResponse.json({ ad: { id, content, cost, ends_at: endsAt.toISOString() } }, { status: 201 });
  } catch {
    await refundSpentCoins(auth.userId, cost, "ad_refund", `広告作成失敗の返金（${days}日間）`);
    return aiError("広告作成に失敗しました。コインは返金されました", 500);
  }
}
