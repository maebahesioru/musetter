import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { getOrCreateWallet, spendCoins, addCoins, refundSpentCoins } from "@/lib/models/wallet";
import { SHOP_CONFIG, SHOP_TRANSACTION_TYPES, GACHA_TABLE, GACHA_TABLE_PREMIUM, GACHA_TABLE_MINI, GACHA_TABLE_MEGA, GACHA_TABLE_ULTRA, GACHA_TABLE_TINY, GACHA_TABLE_SILVER, GACHA_TABLE_GOLD, GACHA_TABLE_COSMIC } from "@/lib/db/schema-economy";
import { acquireKeyedLock } from "@/lib/locks";
import { rows, one } from "@/lib/aiOps";
import { createNotification } from "@/lib/models/notification";
import { checkIdempotency, storeIdempotentResult } from "@/lib/idempotency";
import { isBlockedBetween } from "@/lib/privacy";
import { expireStaleBlueBadges } from "@/lib/models/verification";

// ショップ商品・自分のサブスクリプション・残高・ハンドル出品・受け取ったギフト
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  await expireStaleBlueBadges();
  const db = await getDb();
  const sp = new URL(request.url).searchParams;
  const page = (prefix: string, fallback: number, max: number) => ({
    limit: clampLimit(sp.get(`${prefix}_limit`), fallback, max),
    offset: clampOffset(sp.get(`${prefix}_offset`)),
  });
  const subscriptionsPage = page("subscriptions", 1000, 1000);
  const listingsPage = page("handle_listings", 50, 200);
  const myListingsPage = page("my_handle_listings", 1000, 1000);
  const giftsReceivedPage = page("gifts_received", 100, 200);
  const giftsSentPage = page("gifts_sent", 100, 200);
  const subscriptions = rows(db, "SELECT * FROM subscriptions WHERE user_id = ? AND datetime(expires_at) > datetime('now') ORDER BY expires_at DESC, id DESC LIMIT ? OFFSET ?", [auth.userId, subscriptionsPage.limit, subscriptionsPage.offset]);
  const wallet = await getOrCreateWallet(auth.userId);
  const handleListings = rows(db, `SELECT hl.*, u.username AS seller_username, u.display_name AS seller_display_name
    FROM handle_listings hl JOIN users u ON u.id = hl.seller_id WHERE hl.status = 'active' ORDER BY hl.created_at DESC, hl.id DESC LIMIT ? OFFSET ?`, [listingsPage.limit, listingsPage.offset]);
  const myListings = rows(db, "SELECT * FROM handle_listings WHERE seller_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?", [auth.userId, myListingsPage.limit, myListingsPage.offset]);
  let giftsReceived: unknown[] = [];
  let giftsSent: unknown[] = [];
  try {
    giftsReceived = rows(db, `SELECT g.item_id, g.sender_id, u.username AS sender_username, g.created_at
      FROM shop_gifts g JOIN users u ON u.id = g.sender_id WHERE g.receiver_id = ? ORDER BY g.created_at DESC, g.id DESC LIMIT ? OFFSET ?`, [auth.userId, giftsReceivedPage.limit, giftsReceivedPage.offset]);
    giftsSent = rows(db, `SELECT g.item_id, g.receiver_id, u.username AS receiver_username, g.price, g.created_at
      FROM shop_gifts g JOIN users u ON u.id = g.receiver_id WHERE g.sender_id = ? ORDER BY g.created_at DESC, g.id DESC LIMIT ? OFFSET ?`, [auth.userId, giftsSentPage.limit, giftsSentPage.offset]);
  } catch { /* テーブル未作成時は空 */ }
  return NextResponse.json({
    items: SHOP_CONFIG,
    gacha_table: GACHA_TABLE,
    gacha_table_premium: GACHA_TABLE_PREMIUM,
    gacha_table_mini: GACHA_TABLE_MINI,
    gacha_table_mega: GACHA_TABLE_MEGA,
    gacha_table_ultra: GACHA_TABLE_ULTRA,
    gacha_table_tiny: GACHA_TABLE_TINY,
    gacha_table_silver: GACHA_TABLE_SILVER,
    gacha_table_gold: GACHA_TABLE_GOLD,
    gacha_table_cosmic: GACHA_TABLE_COSMIC,
    subscriptions,
    balance: wallet.balance,
    locked_balance: wallet.locked_balance ?? 0,
    transferable_balance: wallet.balance - (wallet.locked_balance ?? 0),
    handle_listings: handleListings,
    my_handle_listings: myListings,
    gifts_received: giftsReceived,
    gifts_sent: giftsSent,
  });
}

// 購入 { item_id, post_id?（ブースト）, target_username? / target_user_id?（ギフト） }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "wallet", 10);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const item = Object.values(SHOP_CONFIG).find((i) => i.id === body.item_id);
  if (!item) return aiError("item_id が不正です", 400);
  const release = await acquireKeyedLock(`purchase:${auth.userId}`);
  try {
    const db = await getDb();
    // 冪等キー（Idempotency-Keyヘッダー/body）: 同内容の再送は結果リプレイ、異内容は409
    const idem = await checkIdempotency(request, auth.userId, "shop_purchase", body);
    if (idem.kind === "response") return idem.response;

    // 種別ごとの事前検証（課金前に弾く）
    let boostPostId: number | null = null;
    let giftTarget: { id: number; username: string } | null = null;
    if (item.kind === "boost" || item.kind === "poll_boost") {
      boostPostId = typeof body.post_id === "number" ? body.post_id : null;
      if (!boostPostId) return aiError("ブーストには post_id が必要です", 400);
      const post = one(db, "SELECT id, user_id FROM posts WHERE id = ?", [boostPostId]);
      if (!post) return aiError("投稿が見つかりません", 404);
      if (Number(post.user_id) !== auth.userId) return aiError("自分の投稿だけブーストできます", 403);
      if (item.kind === "poll_boost" && !one(db, "SELECT id FROM polls WHERE post_id = ?", [boostPostId])) {
        return aiError("投票付き投稿だけ投票ブーストできます", 400);
      }
    }
    if (item.kind === "gift") {
      if (typeof body.target_user_id === "number") {
        const u = one(db, "SELECT id, username FROM users WHERE id = ?", [body.target_user_id]);
        if (u) giftTarget = { id: Number(u.id), username: String(u.username) };
      } else if (typeof body.target_username === "string" && body.target_username.trim()) {
        const u = one(db, "SELECT id, username FROM users WHERE lower(username) = lower(?)", [body.target_username.trim().replace(/^@/, "")]);
        if (u) giftTarget = { id: Number(u.id), username: String(u.username) };
      }
      if (!giftTarget) return aiError("ギフトの宛先（target_username / target_user_id）が見つかりません", 404);
      if (giftTarget.id === auth.userId) return aiError("自分にはギフトを贈れません", 400);
      if (await isBlockedBetween(auth.userId, giftTarget.id)) return aiError("ブロック関係の相手にはギフトを贈れません", 403);
    }

    const wallet = await getOrCreateWallet(auth.userId);
    if (wallet.balance < item.price) return aiError(`残高が不足しています（必要: ${item.price}、残高: ${wallet.balance}）`, 400);

    const txType =
      item.kind === "boost" || item.kind === "poll_boost" ? SHOP_TRANSACTION_TYPES.POST_BOOST
      : item.kind === "gacha" ? SHOP_TRANSACTION_TYPES.GACHA_PURCHASE
      : item.kind === "gift" ? SHOP_TRANSACTION_TYPES.GIFT_SENT
      : item.kind === "consumable" ? SHOP_TRANSACTION_TYPES.USERNAME_PASS
      : SHOP_TRANSACTION_TYPES.SUBSCRIPTION_PURCHASE;
    // ギフト・ガチャは送金可残高のみ（自己発行分の換金・価値移転を封じる）
    const spend = await spendCoins(auth.userId, item.price, txType, `${item.name}購入`, undefined, undefined,
      { unlockedOnly: item.kind === "gift" || item.kind === "gacha" });
    if (!spend.success) return aiError(spend.error || "残高が不足しています", 400);

    try {
      if (item.kind === "subscription" || item.kind === "bundle") {
        // 期間違い商品は subscription_type、バンドルは grants の各サブスクリプションを付与する
        const subTypes = item.kind === "bundle" ? (item.grants ?? []) : [item.subscription_type ?? item.id];
        const granted: { type: string; expires_at: string; extended: boolean }[] = [];
        for (const subType of subTypes) {
          // 有効中なら期限を延長、切れていれば新規。starts_at更新で「最後に購入した装飾」が優先表示される
          const existing = one(db, "SELECT id, expires_at FROM subscriptions WHERE user_id = ? AND type = ? AND datetime(expires_at) > datetime('now') ORDER BY expires_at DESC, id DESC LIMIT 1", [auth.userId, subType]);
          const expiresAt = existing ? new Date(String(existing.expires_at)) : new Date();
          expiresAt.setDate(expiresAt.getDate() + item.duration_days);
          if (existing) {
            db.run("UPDATE subscriptions SET expires_at = ?, starts_at = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE id = ?", [expiresAt.toISOString(), Number(existing.id)]);
          } else {
            db.run("INSERT INTO subscriptions (user_id, type, starts_at, expires_at) VALUES (?, ?, strftime('%Y-%m-%d %H:%M:%f', 'now'), ?)", [auth.userId, subType, expiresAt.toISOString()]);
          }
          if (["blue_badge", "badge_gold", "badge_gray", "badge_purple", "premium"].includes(subType)) db.run("UPDATE users SET is_verified = 1 WHERE id = ?", [auth.userId]);
          granted.push({ type: subType, expires_at: expiresAt.toISOString(), extended: !!existing });
        }
        await saveDb();
        return await storeIdempotentResult(idem, auth.userId, "shop_purchase", 201, { purchased: item.id, expires_at: granted[0]?.expires_at, extended: granted[0]?.extended ?? false, granted });
      }

      if (item.kind === "boost" && boostPostId) {
        try { db.run("ALTER TABLE posts ADD COLUMN boosted_until DATETIME"); } catch { /* 既存 */ }
        const cur = one(db, "SELECT boosted_until FROM posts WHERE id = ?", [boostPostId]);
        const base = cur?.boosted_until && new Date(String(cur.boosted_until)).getTime() > Date.now()
          ? new Date(String(cur.boosted_until)) : new Date();
        base.setHours(base.getHours() + 24 * item.duration_days);
        db.run("UPDATE posts SET boosted_until = ? WHERE id = ?", [base.toISOString(), boostPostId]);
        await saveDb();
        return await storeIdempotentResult(idem, auth.userId, "shop_purchase", 201, { purchased: item.id, post_id: boostPostId, boosted_until: base.toISOString() });
      }

      if (item.kind === "poll_boost" && boostPostId) {
        // 投票期限を duration_days 日延長（終了済みなら今から）＋投稿ブースト同期間
        const poll = one(db, "SELECT ends_at FROM polls WHERE post_id = ?", [boostPostId]);
        const endsBase = poll?.ends_at && new Date(String(poll.ends_at)).getTime() > Date.now()
          ? new Date(String(poll.ends_at)) : new Date();
        endsBase.setHours(endsBase.getHours() + 24 * item.duration_days);
        try { db.run("ALTER TABLE polls ADD COLUMN notified_at DATETIME"); } catch { /* 既存 */ }
        // 期限延長で再び終了通知の対象に戻す
        db.run("UPDATE polls SET ends_at = ?, notified_at = NULL WHERE post_id = ?", [endsBase.toISOString(), boostPostId]);
        try { db.run("ALTER TABLE posts ADD COLUMN boosted_until DATETIME"); } catch { /* 既存 */ }
        const cur = one(db, "SELECT boosted_until FROM posts WHERE id = ?", [boostPostId]);
        const boostBase = cur?.boosted_until && new Date(String(cur.boosted_until)).getTime() > Date.now()
          ? new Date(String(cur.boosted_until)) : new Date();
        boostBase.setHours(boostBase.getHours() + 24 * item.duration_days);
        db.run("UPDATE posts SET boosted_until = ? WHERE id = ?", [boostBase.toISOString(), boostPostId]);
        await saveDb();
        return await storeIdempotentResult(idem, auth.userId, "shop_purchase", 201, { purchased: item.id, post_id: boostPostId, poll_ends_at: endsBase.toISOString(), boosted_until: boostBase.toISOString() });
      }

      if (item.kind === "gacha") {
        const table = item.id === "gacha_box_premium" ? GACHA_TABLE_PREMIUM : item.id === "gacha_box_mini" ? GACHA_TABLE_MINI : item.id === "gacha_box_mega" ? GACHA_TABLE_MEGA : item.id === "gacha_box_ultra" ? GACHA_TABLE_ULTRA : item.id === "gacha_box_tiny" ? GACHA_TABLE_TINY : item.id === "gacha_box_silver" ? GACHA_TABLE_SILVER : item.id === "gacha_box_gold" ? GACHA_TABLE_GOLD : item.id === "gacha_box_cosmic" ? GACHA_TABLE_COSMIC : GACHA_TABLE;
        const roll = Math.random() * 100;
        let acc = 0;
        let prize = table[0].amount;
        for (const row of table) {
          acc += row.probability;
          if (roll < acc) { prize = row.amount; break; }
        }
        await addCoins(auth.userId, prize, SHOP_TRANSACTION_TYPES.GACHA_PRIZE, `${item.name}当選 ${prize} MSC`);
        const after = await getOrCreateWallet(auth.userId);
        return await storeIdempotentResult(idem, auth.userId, "shop_purchase", 201, { purchased: item.id, prize, balance: after.balance });
      }

      if (item.kind === "gift" && giftTarget) {
        db.run("INSERT INTO shop_gifts (sender_id, receiver_id, item_id, price) VALUES (?, ?, ?, ?)",
          [auth.userId, giftTarget.id, item.id, item.price]);
        await saveDb();
        await createNotification(giftTarget.id, auth.userId, "gift", undefined, undefined, { data: { item_id: item.id, price: item.price } });
        return await storeIdempotentResult(idem, auth.userId, "shop_purchase", 201, { purchased: item.id, gifted_to: giftTarget.username });
      }

      // consumable: ユーザー名変更パス
      db.run("UPDATE users SET username_change_count = 0, username_changed_at = NULL WHERE id = ?", [auth.userId]);
      await saveDb();
      return await storeIdempotentResult(idem, auth.userId, "shop_purchase", 201, { purchased: item.id, effect: "username_change_limit_reset" });
    } catch {
      await refundSpentCoins(auth.userId, item.price, "refund", `${item.name}購入失敗の返金`, undefined, undefined, { lockedAmount: spend.lockedSpent });
      return aiError("購入処理に失敗しました。コインは返金されました", 500);
    }
  } finally { release(); }
}
