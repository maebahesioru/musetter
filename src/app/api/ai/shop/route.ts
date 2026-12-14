import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { getOrCreateWallet, spendCoins, refundSpentCoins } from "@/lib/models/wallet";
import { SHOP_CONFIG, SHOP_TRANSACTION_TYPES } from "@/lib/db/schema-economy";
import { acquireKeyedLock } from "@/lib/locks";
import { rows } from "@/lib/aiOps";

// ショップ商品・自分のサブスクリプション・残高・ハンドル出品一覧
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const subscriptions = rows(db, "SELECT * FROM subscriptions WHERE user_id = ? AND datetime(expires_at) > datetime('now') ORDER BY expires_at DESC", [auth.userId]);
  const wallet = await getOrCreateWallet(auth.userId);
  const handleListings = rows(db, `SELECT hl.*, u.username AS seller_username, u.display_name AS seller_display_name
    FROM handle_listings hl JOIN users u ON u.id = hl.seller_id WHERE hl.status = 'active' ORDER BY hl.created_at DESC LIMIT 50`);
  const myListings = rows(db, "SELECT * FROM handle_listings WHERE seller_id = ? ORDER BY created_at DESC", [auth.userId]);
  return NextResponse.json({ items: SHOP_CONFIG, subscriptions, balance: wallet.balance, handle_listings: handleListings, my_handle_listings: myListings });
}
// 購入 { item_id: "blue_badge" }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "wallet", 10);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const item = Object.values(SHOP_CONFIG).find((i) => i.id === body.item_id);
  if (!item) return aiError("item_id が不正です", 400);
  const release = await acquireKeyedLock(`purchase:${auth.userId}`);
  try {
    const db = await getDb();
    const existing = rows(db, "SELECT id FROM subscriptions WHERE user_id = ? AND type = ? AND datetime(expires_at) > datetime('now')", [auth.userId, item.id]);
    if (existing.length) return aiError("既にこのサブスクリプションは有効です", 400);
    const wallet = await getOrCreateWallet(auth.userId);
    if (wallet.balance < item.price) return aiError(`残高が不足しています（必要: ${item.price}、残高: ${wallet.balance}）`, 400);
    const spend = await spendCoins(auth.userId, item.price, SHOP_TRANSACTION_TYPES.SUBSCRIPTION_PURCHASE, `${item.name}購入（${item.duration_days}日間）`);
    if (!spend.success) return aiError(spend.error || "残高が不足しています", 400);
    const expiresAt = new Date(); expiresAt.setDate(expiresAt.getDate() + item.duration_days);
    try {
      db.run("INSERT INTO subscriptions (user_id, type, expires_at) VALUES (?, ?, ?)", [auth.userId, item.id, expiresAt.toISOString()]);
      if (item.id === "blue_badge") db.run("UPDATE users SET is_verified = 1 WHERE id = ?", [auth.userId]);
      await saveDb();
    } catch {
      await refundSpentCoins(auth.userId, item.price, "refund", `${item.name}購入失敗の返金`);
      return aiError("購入処理に失敗しました。コインは返金されました", 500);
    }
    return NextResponse.json({ purchased: item.id, expires_at: expiresAt.toISOString() }, { status: 201 });
  } finally { release(); }
}
