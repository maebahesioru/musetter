import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { sanitizeContent } from "@/lib/sanitize";
import { getOrCreateWallet, spendCoins, refundSpentCoins } from "@/lib/models/wallet";
import { AD_CONFIG, AD_TRANSACTION_TYPES } from "@/lib/db/schema-economy";
import { rows } from "@/lib/aiOps";
import { checkIdempotency, storeIdempotentResult } from "@/lib/idempotency";
import { acquireKeyedLock } from "@/lib/locks";

// 掲載中広告と自分の広告
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const sp = new URL(request.url).searchParams;
  const adsLimit = clampLimit(sp.get("ads_limit") ?? sp.get("limit"), 20, 100);
  const adsOffset = clampOffset(sp.get("ads_offset") ?? sp.get("offset"));
  const myAdsLimit = clampLimit(sp.get("my_ads_limit"), 50, 200);
  const myAdsOffset = clampOffset(sp.get("my_ads_offset"));
  // 他人の広告の成果指標（impressions/clicks）は返さない（自分の分は my_ads に含む）
  const ads = rows(db, `SELECT a.id, a.user_id, a.content, a.image_url, a.link_url, a.ends_at, a.created_at,
    u.username, u.display_name, u.avatar_url FROM ads a JOIN users u ON u.id = a.user_id
    WHERE a.status = 'active' AND datetime(a.ends_at) > datetime('now') AND (a.starts_at IS NULL OR datetime(a.starts_at) <= datetime('now')) ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`, [adsLimit, adsOffset]);
  const myAds = rows(db, "SELECT * FROM ads WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?", [auth.userId, myAdsLimit, myAdsOffset]);
  return NextResponse.json({ ads, my_ads: myAds, config: AD_CONFIG, ads_limit: adsLimit, ads_offset: adsOffset, my_ads_limit: myAdsLimit, my_ads_offset: myAdsOffset });
}
// 広告出稿 { content, days?, image_url?, link_url?, idempotency_key? }
export async function POST(request: NextRequest) {
  const authPeek = await requireAi(request, "wallet", 10);
  if (!isAiAuth(authPeek)) return authPeek;
  const release = await acquireKeyedLock(`purchase:${authPeek.userId}`);
  try {
    return await postAd(request, authPeek.userId);
  } finally { release(); }
}
async function postAd(request: NextRequest, userId: number) {
  const auth = { userId };
  const body = await readJson(request);
  const idem = await checkIdempotency(request, auth.userId, "ad_create", body);
  if (idem.kind === "response") return idem.response;
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "").trim();
  if (!content || content.length > AD_CONFIG.MAX_CONTENT_LENGTH) return aiError(`content は1〜${AD_CONFIG.MAX_CONTENT_LENGTH}文字です`, 400);
  if (body.days !== undefined && (typeof body.days !== "number" || !Number.isInteger(body.days) || body.days < AD_CONFIG.MIN_DAYS || body.days > AD_CONFIG.MAX_DAYS)) {
    return aiError(`days は${AD_CONFIG.MIN_DAYS}〜${AD_CONFIG.MAX_DAYS}の整数です`, 400);
  }
  const days = typeof body.days === "number" ? body.days : 1;
  const cost = AD_CONFIG.COST_PER_DAY * days;
  const url = (v: unknown) => {
    if (typeof v !== "string" || !v.trim()) return null;
    if (v.trim().length > 2048) return undefined;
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
    return await storeIdempotentResult(idem, auth.userId, "ad_create", 201, { ad: { id, content, cost, ends_at: endsAt.toISOString() } });
  } catch {
    await refundSpentCoins(auth.userId, cost, "ad_refund", `広告作成失敗の返金（${days}日間）`, undefined, undefined, { lockedAmount: spend.lockedSpent });
    return aiError("広告作成に失敗しました。コインは返金されました", 500);
  }
}
