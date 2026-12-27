import type { NextRequest } from "next/server";

import { fail, must, need, one, rows, run, saveDb, sure, val } from "../db";
import type { TransactionType } from "../db/tables";
import { checkIdempotency } from "../idempotency";
import { isBlockedBetween } from "../privacy";
import { parseDbDate } from "../utils/date";
import { createNotification } from "./notification";
import { handleFeePercent } from "./shop";
import {
  addCoins,
  charge,
  debit,
  getOrCreateWallet,
  refundSpentCoins,
  reverseEarnedCoins,
} from "./wallet";

const LISTING = "UPDATE handle_listings SET updated_at = datetime('now'), status = ";
export const listings = (extra: string, rest: string, ...p: (string | number)[]) =>
  rows(
    `SELECT hl.*, u.username AS seller_username, u.display_name AS seller_display_name${extra} FROM handle_listings hl JOIN users u ON u.id = hl.seller_id WHERE ${rest} LIMIT ? OFFSET ?`,
    ...p,
  );

export const sellHandle = (
  u: number,
  price: number,
  description: string | null,
  busy: string,
  log?: boolean,
) => {
  const me = sure(one("SELECT username, created_at FROM users WHERE id = ?", u)),
    { username } = me;
  need(
    Math.floor((Date.now() - parseDbDate(me.created_at).getTime()) / 86400000) >= 7,
    "アカウント作成から7日以上経過している必要があります",
  );
  need(username.length >= 3, "ユーザー名は3文字以上である必要があります");
  need(!val("SELECT 1 FROM handle_listings WHERE seller_id = ? AND status = 'active'", u), busy);
  run("DELETE FROM handle_listings WHERE username = ? AND status != 'active'", username);
  try {
    const id = must(
      "INSERT INTO handle_listings (seller_id, username, price, description) VALUES (?, ?, ?, ?) RETURNING id",
      u,
      username,
      price,
      description,
    );
    saveDb();
    return { id, username, price };
  } catch (e) {
    if (log) console.error("Handle listing insert error:", e);
    return fail("このハンドルは既に出品されています", 409);
  }
};
export const cancelHandle = (id: number, u: number) => {
  need(
    val(
      LISTING + "'cancelled' WHERE id = ? AND seller_id = ? AND status = 'active' RETURNING id",
      id,
      u,
    ),
    "出品が見つかりません",
    404,
  );
  saveDb();
};

export const buyHandle = (r: NextRequest, u: number, b: object, id: number, ai: boolean) => {
  const done = checkIdempotency(r, u, "handle_purchase", b),
    l = one(
      "SELECT hl.*, u.username AS owner FROM handle_listings hl JOIN users u ON u.id = hl.seller_id WHERE hl.id = ?",
      id,
    ),
    unit = ai ? "" : "コイン";
  need(l?.status !== "sold", "この出品は既に売却済みです", 409);
  need(l?.status !== "processing", "この出品は現在購入処理中です", 409);
  need(l?.status === "active", "出品が見つかりません", 404);
  const { seller_id: seller, username: handle, price, owner } = l;
  need(seller !== u, ai ? "自分の出品は買えません" : "自分の出品は購入できません");
  need(!isBlockedBetween(u, seller), "ブロック関係の相手のハンドルは購入できません", 403);
  need(
    owner.toLowerCase() === handle.toLowerCase(),
    ai
      ? "出品ハンドルと現在のusernameが一致しません"
      : "この出品は無効です（売り手のユーザー名が変更されています）。出品者に再出品を依頼してください",
    409,
  );
  need(
    !val("SELECT 1 FROM users WHERE LOWER(username) = ? AND id != ?", handle.toLowerCase(), seller),
    "このハンドルは既に他のユーザーが使用しています",
    409,
  );
  const { balance } = getOrCreateWallet(u);
  need(balance >= price, `残高が不足しています（必要: ${price}${unit}、残高: ${balance}${unit}）`);
  const old = must("SELECT username FROM users WHERE id = ?", u),
    pct = handleFeePercent(seller, 15),
    fee = Math.floor((price * pct) / 100),
    received = price - fee,
    name = "ハンドル" + (ai ? ` @${handle} ` : `「@${handle}」`),
    wo = ai ? "" : "を";
  return done(200, () => {
    charge(u, "購入処理", () => {
      debit(u, price, "handle_purchase", `${name}${wo}購入`, seller, id, true);
      addCoins(
        seller,
        received,
        "handle_sale",
        `${name}${wo}売却（手数料${ai ? `${pct}%=${fee} MSC差引` : fee + unit}）`,
        u,
        id,
      );
      for (const names of [
        [`${ai ? "tmp" : "_sold"}_${Date.now()}_${ai ? u : seller}`, seller],
        [handle, u],
        [old, seller],
      ])
        run("UPDATE users SET username = ? WHERE id = ?", ...names);
      run(LISTING + "'sold', buyer_id = ?, sold_at = datetime('now') WHERE id = ?", u, id);
      run(LISTING + "'cancelled' WHERE seller_id = ? AND status = 'active'", u);
      createNotification(seller, u, "handle_sale", undefined, undefined, {
        handle,
        price,
        received,
        fee,
      });
    });
    return ai
      ? { purchased: handle, price, new_username: handle, old_username: old, fee_percent: pct }
      : {
          success: true,
          message: `ハンドル「@${handle}」を購入しました！あなたの新しいユーザー名は @${handle} です。`,
          newUsername: handle,
          oldUsername: old,
        };
  });
};

export const recoverProcessingHandleListings = () => {
  let refunded = 0,
    clawedBack = 0;
  const list = rows(
      "SELECT id, seller_id, buyer_id, username FROM handle_listings WHERE status = 'processing' ORDER BY id ASC",
    ),
    exists = (u: number) => !!val("SELECT 1 FROM users WHERE id = ?", u);
  for (const { id, seller_id, buyer_id, username } of list) {
    const sums = (type: TransactionType) =>
        rows(
          "SELECT user_id u, COALESCE(SUM(amount), 0) n FROM transactions WHERE related_post_id = ? AND type = ? GROUP BY user_id",
          id,
          type,
        ),
      bought = sums("handle_purchase").find((x) => x.n < 0),
      sold = sums("handle_sale").find((x) => x.n > 0);
    if (bought)
      if (exists(bought.u)) {
        refundSpentCoins(
          bought.u,
          -bought.n,
          "handle_purchase",
          `ハンドル「@${username}」購入中断の返金`,
          seller_id,
          id,
        );
        refunded++;
      } else
        console.warn(
          `[Handles] buyer ${bought.u} no longer exists; skipping refund for listing ${id}`,
        );
    if (sold)
      if (exists(sold.u)) {
        reverseEarnedCoins(
          sold.u,
          sold.n,
          "handle_sale",
          `ハンドル「@${username}」売却中断の返金`,
          bought?.u ?? buyer_id ?? undefined,
          id,
        );
        clawedBack++;
      } else
        console.warn(
          `[Handles] seller ${sold.u} no longer exists; skipping clawback for listing ${id}`,
        );
    run(LISTING + "'active', buyer_id = NULL WHERE id = ?", id);
  }
  if (list.length) {
    saveDb();
    console.log(
      `[Handles] recovered ${list.length} processing listing(s): refunded=${refunded} clawedBack=${clawedBack}`,
    );
  }
  return { recovered: list.length, refunded, clawedBack };
};
