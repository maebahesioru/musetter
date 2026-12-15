import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { getOrCreateWallet, spendCoins, addCoins, refundSpentCoins } from "@/lib/models/wallet";
import { SHOP_TRANSACTION_TYPES, HANDLE_MARKET_CONFIG } from "@/lib/db/schema-economy";
import { handleFeePercent } from "@/lib/models/shop";
import { acquireKeyedLock } from "@/lib/locks";
import { rows, one } from "@/lib/aiOps";

// ハンドルマーケット一覧
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const sp = new URL(request.url).searchParams;
  const conds = ["hl.status = 'active'"]; const args: (string | number)[] = [];
  const search = sp.get("search"); if (search) { conds.push("hl.username LIKE ?"); args.push(`%${search}%`); }
  const minP = Number(sp.get("min_price")); if (minP > 0) { conds.push("hl.price >= ?"); args.push(minP); }
  const maxP = Number(sp.get("max_price")); if (maxP > 0) { conds.push("hl.price <= ?"); args.push(maxP); }
  const order = sp.get("sort") === "price_asc" ? "hl.price ASC" : sp.get("sort") === "price_desc" ? "hl.price DESC" : sp.get("sort") === "oldest" ? "hl.created_at ASC" : "hl.created_at DESC";
  const listings = rows(db, `SELECT hl.*, u.username AS seller_username, u.display_name AS seller_display_name
    FROM handle_listings hl JOIN users u ON u.id = hl.seller_id WHERE ${conds.join(" AND ")} ORDER BY ${order} LIMIT 50`, args);
  const mine = rows(db, "SELECT * FROM handle_listings WHERE seller_id = ? ORDER BY created_at DESC", [auth.userId]);
  return NextResponse.json({ listings, my_listings: mine });
}
// { action: "sell", price, description? } 自分のusernameを出品
// { action: "buy", listing_id } 出品ハンドルを購入してusernameを交換
// { action: "cancel", listing_id } 出品取消
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "wallet", 10);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const action = typeof body.action === "string" ? body.action : "";
  const db = await getDb();
  if (action === "sell") {
    const price = typeof body.price === "number" ? Math.floor(body.price) : NaN;
    if (!Number.isFinite(price) || price < 10 || price > 1000000) return aiError("price は10〜1000000コインです", 400);
    const me = one(db, "SELECT username FROM users WHERE id = ?", [auth.userId]);
    if (!me) return aiError("ユーザーが見つかりません", 404);
    const active = one(db, "SELECT id FROM handle_listings WHERE seller_id = ? AND status = 'active'", [auth.userId]);
    if (active) return aiError("既に出品中です", 400);
    db.run("DELETE FROM handle_listings WHERE username = ? AND status != 'active'", [String(me.username)]);
    db.run("INSERT INTO handle_listings (seller_id, username, price, description) VALUES (?, ?, ?, ?)",
      [auth.userId, String(me.username), price, typeof body.description === "string" ? body.description.slice(0, 200) : null]);
    const id = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
    await saveDb();
    return NextResponse.json({ listing: { id, username: me.username, price } }, { status: 201 });
  }
  if (action === "cancel") {
    const listingId = typeof body.listing_id === "number" ? body.listing_id : null;
    if (!listingId) return aiError("listing_id が必要です", 400);
    const removed = db.exec("UPDATE handle_listings SET status = 'cancelled', updated_at = datetime('now') WHERE id = ? AND seller_id = ? AND status = 'active' RETURNING id", [listingId, auth.userId]);
    if (!removed.length || !removed[0].values.length) return aiError("出品が見つかりません", 404);
    await saveDb();
    return NextResponse.json({ cancelled: true, listing_id: listingId });
  }
  if (action === "buy") {
    const listingId = typeof body.listing_id === "number" ? body.listing_id : null;
    if (!listingId) return aiError("listing_id が必要です", 400);
    const release = await acquireKeyedLock(`handle-buy:${listingId}`);
    try {
      const listing = one(db, "SELECT * FROM handle_listings WHERE id = ? AND status = 'active'", [listingId]);
      if (!listing) return aiError("出品が見つかりません", 404);
      const sellerId = Number(listing.seller_id);
      if (sellerId === auth.userId) return aiError("自分の出品は買えません", 400);
      const price = Number(listing.price);
      const handle = String(listing.username);
      const seller = one(db, "SELECT username FROM users WHERE id = ?", [sellerId]);
      const buyer = one(db, "SELECT username FROM users WHERE id = ?", [auth.userId]);
      if (!seller || !buyer) return aiError("ユーザーが見つかりません", 404);
      if (String(seller.username).toLowerCase() !== handle.toLowerCase()) return aiError("出品ハンドルと現在のusernameが一致しません", 400);
      const wallet = await getOrCreateWallet(auth.userId);
      if (wallet.balance < price) return aiError(`残高が不足しています（必要: ${price}、残高: ${wallet.balance}）`, 400);
      const spend = await spendCoins(auth.userId, price, SHOP_TRANSACTION_TYPES.HANDLE_PURCHASE, `ハンドル @${handle} 購入`);
      if (!spend.success) return aiError(spend.error || "残高が不足しています", 400);
      try {
        const temp = `tmp_${Date.now()}_${auth.userId}`;
        db.run("UPDATE users SET username = ? WHERE id = ?", [temp, sellerId]);
        db.run("UPDATE users SET username = ? WHERE id = ?", [handle, auth.userId]);
        db.run("UPDATE users SET username = ? WHERE id = ?", [String(buyer.username), sellerId]);
        db.run("UPDATE handle_listings SET status = 'sold', buyer_id = ?, updated_at = datetime('now') WHERE id = ?", [auth.userId, listingId]);
        await saveDb();
        const feePercent = handleFeePercent(db, sellerId, HANDLE_MARKET_CONFIG.PLATFORM_FEE_PERCENT);
        const fee = Math.floor((price * feePercent) / 100);
        await addCoins(sellerId, price - fee, SHOP_TRANSACTION_TYPES.HANDLE_SALE, `ハンドル @${handle} 売却（手数料${feePercent}%=${fee} MSC差引）`);
      } catch (e) {
        await refundSpentCoins(auth.userId, price, "refund", `ハンドル @${handle} 購入失敗の返金`);
        return aiError("購入処理に失敗しました。コインは返金されました", 500);
      }
      return NextResponse.json({ purchased: handle, price, new_username: handle, fee_percent: handleFeePercent(db, sellerId, HANDLE_MARKET_CONFIG.PLATFORM_FEE_PERCENT) });
    } finally { release(); }
  }
  return aiError("action は sell|buy|cancel です", 400);
}
