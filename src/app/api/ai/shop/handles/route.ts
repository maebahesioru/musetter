import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { getOrCreateWallet, spendCoins, addCoins, refundSpentCoins, reverseEarnedCoins } from "@/lib/models/wallet";
import { parseDbDate } from "@/lib/utils/date";
import { SHOP_TRANSACTION_TYPES, HANDLE_MARKET_CONFIG } from "@/lib/db/schema-economy";
import { handleFeePercent } from "@/lib/models/shop";
import { acquireKeyedLock } from "@/lib/locks";
import { rows, one } from "@/lib/aiOps";
import { isBlockedBetween } from "@/lib/privacy";
import { createNotification } from "@/lib/models/notification";
import { checkIdempotency, storeIdempotentResult } from "@/lib/idempotency";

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
  const order = sp.get("sort") === "price_asc" ? "hl.price ASC, hl.id ASC" : sp.get("sort") === "price_desc" ? "hl.price DESC, hl.id DESC" : sp.get("sort") === "oldest" ? "hl.created_at ASC, hl.id ASC" : "hl.created_at DESC, hl.id DESC";
  const listings = rows(db, `SELECT hl.*, u.username AS seller_username, u.display_name AS seller_display_name
    FROM handle_listings hl JOIN users u ON u.id = hl.seller_id WHERE ${conds.join(" AND ")} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...args, clampLimit(sp.get("limit"), 50, 200), clampOffset(sp.get("offset"))]);
  const mine = rows(db, "SELECT * FROM handle_listings WHERE seller_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
    [auth.userId, clampLimit(sp.get("my_limit"), 1000, 1000), clampOffset(sp.get("my_offset"))]);
  return NextResponse.json({ listings, my_listings: mine });
}
// { action: "sell", price, description? } 自分のusernameを出品
// { action: "buy", listing_id } 出品ハンドルを購入してusernameを交換
// { action: "cancel", listing_id } 出品取消
// 購入・出品・取消はUI版（src/app/api/shop/handles）とロック・補償処理を揃える
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "wallet", 10);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const action = typeof body.action === "string" ? body.action : "";
  const db = await getDb();
  if (action === "sell") {
    const price = typeof body.price === "number" && Number.isInteger(body.price) ? body.price : NaN;
    if (!Number.isFinite(price) || price < HANDLE_MARKET_CONFIG.MIN_PRICE || price > HANDLE_MARKET_CONFIG.MAX_PRICE) {
      return aiError(`price は${HANDLE_MARKET_CONFIG.MIN_PRICE}〜${HANDLE_MARKET_CONFIG.MAX_PRICE}コインです`, 400);
    }
    if (typeof body.description === "string" && body.description.length > HANDLE_MARKET_CONFIG.MAX_DESCRIPTION_LENGTH) {
      return aiError(`description は${HANDLE_MARKET_CONFIG.MAX_DESCRIPTION_LENGTH}文字以内です`, 400);
    }
    const release = await acquireKeyedLock("handle-market");
    try {
      const me = one(db, "SELECT username, created_at FROM users WHERE id = ?", [auth.userId]);
      if (!me) return aiError("ユーザーが見つかりません", 404);
      const accountAgeDays = Math.floor((Date.now() - parseDbDate(String(me.created_at)).getTime()) / (1000 * 60 * 60 * 24));
      if (accountAgeDays < HANDLE_MARKET_CONFIG.MIN_ACCOUNT_AGE_DAYS) {
        return aiError(`アカウント作成から${HANDLE_MARKET_CONFIG.MIN_ACCOUNT_AGE_DAYS}日以上経過している必要があります`, 400);
      }
      if (String(me.username).length < HANDLE_MARKET_CONFIG.MIN_USERNAME_LENGTH) {
        return aiError(`ユーザー名は${HANDLE_MARKET_CONFIG.MIN_USERNAME_LENGTH}文字以上である必要があります`, 400);
      }
      const active = one(db, "SELECT id FROM handle_listings WHERE seller_id = ? AND status = 'active'", [auth.userId]);
      if (active) return aiError("既に出品中です", 400);
      db.run("DELETE FROM handle_listings WHERE username = ? AND status != 'active'", [String(me.username)]);
      try {
        db.run("INSERT INTO handle_listings (seller_id, username, price, description) VALUES (?, ?, ?, ?)",
          [auth.userId, String(me.username), price, typeof body.description === "string" ? body.description : null]);
      } catch {
        return aiError("このハンドルは既に出品されています", 409);
      }
      const id = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
      await saveDb();
      return NextResponse.json({ listing: { id, username: me.username, price } }, { status: 201 });
    } finally { release(); }
  }
  if (action === "cancel") {
    const listingId = typeof body.listing_id === "number" ? body.listing_id : null;
    if (!listingId) return aiError("listing_id が必要です", 400);
    const release = await acquireKeyedLock("handle-market");
    try {
      const removed = db.exec("UPDATE handle_listings SET status = 'cancelled', updated_at = datetime('now') WHERE id = ? AND seller_id = ? AND status = 'active' RETURNING id", [listingId, auth.userId]);
      if (!removed.length || !removed[0].values.length) return aiError("出品が見つかりません", 404);
      await saveDb();
      return NextResponse.json({ cancelled: true, listing_id: listingId });
    } finally { release(); }
  }
  if (action === "buy") {
    const listingId = typeof body.listing_id === "number" ? body.listing_id : null;
    if (!listingId) return aiError("listing_id が必要です", 400);
    // UI版と同じ順序でロックする: 購入者単位 → 市場全体（ユーザー名交換の競合防止）
    const releasePurchase = await acquireKeyedLock(`purchase:${auth.userId}`);
    let releaseMarket: (() => void) | null = null;
    try {
      releaseMarket = await acquireKeyedLock("handle-market");
      // 冪等キー: 同内容の再送は売却済み409ではなく結果リプレイ、異内容は409
      const idem = await checkIdempotency(request, auth.userId, "handle_purchase", body);
      if (idem.kind === "response") return idem.response;
      const listing = one(db, "SELECT * FROM handle_listings WHERE id = ? AND status = 'active'", [listingId]);
      if (!listing) {
        const existing = one(db, "SELECT status FROM handle_listings WHERE id = ?", [listingId]);
        if (existing && String(existing.status) === "sold") return aiError("この出品は既に売却済みです", 409);
        if (existing && String(existing.status) === "processing") return aiError("この出品は現在購入処理中です", 409);
        return aiError("出品が見つかりません", 404);
      }
      const sellerId = Number(listing.seller_id);
      if (sellerId === auth.userId) return aiError("自分の出品は買えません", 400);
      if (await isBlockedBetween(auth.userId, sellerId)) return aiError("ブロック関係の相手のハンドルは購入できません", 403);
      const price = Number(listing.price);
      const handle = String(listing.username);
      const seller = one(db, "SELECT username FROM users WHERE id = ?", [sellerId]);
      const buyer = one(db, "SELECT username FROM users WHERE id = ?", [auth.userId]);
      if (!seller || !buyer) return aiError("ユーザーが見つかりません", 404);
      const sellerUsername = String(seller.username);
      const buyerUsername = String(buyer.username);
      if (sellerUsername.toLowerCase() !== handle.toLowerCase()) {
        return aiError("出品ハンドルと現在のusernameが一致しません", 409);
      }
      const holder = one(db, "SELECT id FROM users WHERE LOWER(username) = ? AND id != ?", [handle.toLowerCase(), sellerId]);
      if (holder) return aiError("このハンドルは既に他のユーザーが使用しています", 409);
      const wallet = await getOrCreateWallet(auth.userId);
      if (wallet.balance < price) return aiError(`残高が不足しています（必要: ${price}、残高: ${wallet.balance}）`, 400);
      const feePercent = handleFeePercent(db, sellerId, HANDLE_MARKET_CONFIG.PLATFORM_FEE_PERCENT);
      const fee = Math.floor((price * feePercent) / 100);
      const sellerReceives = price - fee;

      // 同時購入を防ぐため、出品を原子的に processing に奪取する
      const claimed = db.exec(
        "UPDATE handle_listings SET status = 'processing', buyer_id = ?, updated_at = datetime('now') WHERE id = ? AND status = 'active' RETURNING id",
        [auth.userId, listingId]);
      if (!claimed.length || claimed[0].values.length !== 1) {
        return aiError("この出品は現在購入処理中か、既に売却済みです", 409);
      }

      let spent = false;
      let credited = false;
      let swapAttempted = false;
      let swapCompleted = false;
      let cancelledListingIds: number[] = [];

      // 台帳の純額（SUM）で補償要否を判定する。過去の失敗試行の返金行が残っていても、
      // 今回の課金分が純額に残るため取りこぼさない（存在有無判定の穴）。
      const listingTxNet = (userId: number, type: string): number => {
        const r = db.exec(
          "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE user_id = ? AND type = ? AND related_post_id = ?",
          [userId, type, listingId]);
        return r.length && r[0].values.length ? Number(r[0].values[0][0]) : 0;
      };
      const resetListingToActive = async (): Promise<boolean> => {
        try {
          db.run("UPDATE handle_listings SET status = 'active', buyer_id = NULL, sold_at = NULL, updated_at = datetime('now') WHERE id = ? AND status IN ('processing', 'sold')", [listingId]);
          await saveDb();
          return true;
        } catch (e) { console.error("Handle listing reset error:", e); return false; }
      };
      const restoreUsernames = (): boolean => {
        try {
          // 売り手を先に戻して購入者の旧usernameを解放してから購入者を戻す
          db.run("UPDATE users SET username = ? WHERE id = ?", [sellerUsername, sellerId]);
          db.run("UPDATE users SET username = ? WHERE id = ?", [buyerUsername, auth.userId]);
          return true;
        } catch (e) { console.error("Handle username restore error:", e); return false; }
      };

      try {
        // 1. 購入者から引く → 2. 売り手へ入金 → 3. ユーザー名交換。
        // 入金が失敗した時点で交換はまだ起きていないので、ハンドルだけ移ることはない。
        const spend = await spendCoins(auth.userId, price, SHOP_TRANSACTION_TYPES.HANDLE_PURCHASE,
          `ハンドル @${handle} 購入`, sellerId, listingId, { unlockedOnly: true });
        if (!spend.success) {
          await resetListingToActive();
          return aiError(spend.error || "残高が不足しています", 400);
        }
        spent = true;
        await addCoins(sellerId, sellerReceives, SHOP_TRANSACTION_TYPES.HANDLE_SALE,
          `ハンドル @${handle} 売却（手数料${feePercent}%=${fee} MSC差引）`, auth.userId, listingId);
        credited = true;

        swapAttempted = true;
        const temp = `tmp_${Date.now()}_${auth.userId}`;
        db.run("UPDATE users SET username = ? WHERE id = ?", [temp, sellerId]);
        db.run("UPDATE users SET username = ? WHERE id = ?", [handle, auth.userId]);
        db.run("UPDATE users SET username = ? WHERE id = ?", [buyerUsername, sellerId]);
        swapAttempted = false;
        swapCompleted = true;

        db.run("UPDATE handle_listings SET status = 'sold', buyer_id = ?, sold_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND status = 'processing'",
          [auth.userId, listingId]);

        // 購入者のusernameが変わったので、購入者の旧active出品は無効化する
        const otherActive = db.exec("SELECT id FROM handle_listings WHERE seller_id = ? AND status = 'active'", [auth.userId]);
        cancelledListingIds = otherActive.length ? otherActive[0].values.map((r) => Number(r[0])) : [];
        db.run("UPDATE handle_listings SET status = 'cancelled', updated_at = datetime('now') WHERE seller_id = ? AND status = 'active'", [auth.userId]);

        await saveDb();
        await createNotification(sellerId, auth.userId, "handle_sale", undefined, undefined,
          { data: { handle, price, received: sellerReceives, fee } });
        return await storeIdempotentResult(idem, auth.userId, "handle_purchase", 200, { purchased: handle, price, new_username: handle, old_username: buyerUsername, fee_percent: feePercent });
      } catch (operationError) {
        console.error("Handle purchase operation error:", operationError);
        // 会計は throw しても内部で巻き戻る場合があるため、取引行を見て補償要否を決める
        const purchaseNet = listingTxNet(auth.userId, SHOP_TRANSACTION_TYPES.HANDLE_PURCHASE);
        const saleNet = listingTxNet(sellerId, SHOP_TRANSACTION_TYPES.HANDLE_SALE);
        spent = purchaseNet < 0;
        credited = saleNet > 0;
        const refundAmount = Math.abs(purchaseNet);
        const reverseAmount = saleNet;

        const restored = (swapAttempted || swapCompleted) ? restoreUsernames() : true;
        let refunded = true;
        if (spent) {
          try {
            await refundSpentCoins(auth.userId, refundAmount, SHOP_TRANSACTION_TYPES.HANDLE_PURCHASE,
              `ハンドル @${handle} 購入失敗の返金`, sellerId, listingId);
            spent = false;
          } catch (e) { console.error("Handle buyer refund error:", e); refunded = false; }
        }
        let reversed = true;
        if (credited) {
          try {
            await reverseEarnedCoins(sellerId, reverseAmount, SHOP_TRANSACTION_TYPES.HANDLE_SALE,
              `ハンドル @${handle} 売却失敗の返金`, auth.userId, listingId);
            credited = false;
          } catch (e) { console.error("Handle seller reversal error:", e); reversed = false; }
        }
        if (cancelledListingIds.length) {
          try {
            db.run(`UPDATE handle_listings SET status = 'active', updated_at = datetime('now') WHERE id IN (${cancelledListingIds.map(() => "?").join(",")}) AND status = 'cancelled'`,
              cancelledListingIds);
          } catch (e) { console.error("Handle cancelled listings restore error:", e); }
        }
        if (restored && refunded && reversed) {
          await resetListingToActive();
          return aiError("購入処理に失敗しました。コインは返金されました", 500);
        }
        // 補償が完遂できなければ processing のまま残し、起動時回収に回す（二重購入防止）
        console.error("Handle purchase rollback incomplete; leaving listing processing for recovery",
          { listingId, restored, refunded, reversed });
        try { await saveDb(); } catch (e) { console.error("Handle rollback save error:", e); }
        return aiError("購入処理に失敗しました。返金処理にも失敗したため、管理者にお問い合わせください", 500);
      }
    } finally {
      releaseMarket?.();
      releasePurchase();
    }
  }
  return aiError("action は sell|buy|cancel です", 400);
}
