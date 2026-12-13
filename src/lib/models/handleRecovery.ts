/**
 * ハンドル市場の processing 孤児の起動時回収。
 *
 * 購入処理は「claim → 購入者減算 → 売り手加算 → ユーザー名交換 → sold 更新」
 * の途中で各ウォレット操作が個別に saveDb する。プロセスが途中で落ちると
 * handle_listings が processing のまま残り、購入者のコインだけ減った状態で
 * 一覧から消えて永久に購入不能になる。
 *
 * 起動直後（リクエスト処理前）は進行中の購入が存在しないため、processing は
 * すべて孤児とみなして取引台帳と照合し、返金・回収して active に戻せる。
 */

import { getDb, saveDb } from "../db";
import { SHOP_TRANSACTION_TYPES } from "../db/schema-economy";
import { refundSpentCoins, reverseEarnedCoins } from "./wallet/core";

type Row = Record<string, unknown>;

function selectRows(
  db: Awaited<ReturnType<typeof getDb>>,
  sql: string,
  params: unknown[]
): Row[] {
  const result = db.exec(sql, params as never[]);
  if (result.length === 0) return [];
  const { columns, values } = result[0];
  return values.map((row) => {
    const obj: Row = {};
    columns.forEach((col, i) => { obj[col] = row[i]; });
    return obj;
  });
}

async function userExists(userId: number): Promise<boolean> {
  const db = await getDb();
  const rows = selectRows(db, `SELECT id FROM users WHERE id = ?`, [userId]);
  return rows.length > 0;
}

export async function recoverProcessingHandleListings(): Promise<{
  recovered: number;
  refunded: number;
  clawedBack: number;
}> {
  const db = await getDb();
  const listings = selectRows(
    db,
    `SELECT id, seller_id, buyer_id, username, price
     FROM handle_listings
     WHERE status = 'processing'
     ORDER BY id ASC`,
    []
  );

  let recovered = 0;
  let refunded = 0;
  let clawedBack = 0;

  for (const listing of listings) {
    const listingId = Number(listing.id);
    const sellerId = Number(listing.seller_id);
    const username = String(listing.username ?? "");

    const txs = selectRows(
      db,
      `SELECT user_id, type, amount
       FROM transactions
       WHERE related_post_id = ? AND type IN (?, ?)
       ORDER BY id ASC`,
      [listingId, SHOP_TRANSACTION_TYPES.HANDLE_PURCHASE, SHOP_TRANSACTION_TYPES.HANDLE_SALE]
    );

    const purchase = txs.find((tx) =>
      tx.type === SHOP_TRANSACTION_TYPES.HANDLE_PURCHASE && Number(tx.amount) < 0
    );
    const purchaseRefund = txs.find((tx) =>
      tx.type === SHOP_TRANSACTION_TYPES.HANDLE_PURCHASE && Number(tx.amount) > 0
    );
    const sale = txs.find((tx) =>
      tx.type === SHOP_TRANSACTION_TYPES.HANDLE_SALE && Number(tx.amount) > 0
    );
    const saleReversal = txs.find((tx) =>
      tx.type === SHOP_TRANSACTION_TYPES.HANDLE_SALE && Number(tx.amount) < 0
    );

    if (purchase && !purchaseRefund) {
      const buyerId = Number(purchase.user_id);
      if (await userExists(buyerId)) {
        await refundSpentCoins(
          buyerId,
          Math.abs(Number(purchase.amount)),
          SHOP_TRANSACTION_TYPES.HANDLE_PURCHASE,
          `ハンドル「@${username}」購入中断の返金`,
          sellerId,
          listingId
        );
        refunded += 1;
      } else {
        console.warn(`[Handles] buyer ${buyerId} no longer exists; skipping refund for listing ${listingId}`);
      }
    }

    if (sale && !saleReversal) {
      const creditedUserId = Number(sale.user_id);
      if (await userExists(creditedUserId)) {
        await reverseEarnedCoins(
          creditedUserId,
          Number(sale.amount),
          SHOP_TRANSACTION_TYPES.HANDLE_SALE,
          `ハンドル「@${username}」売却中断の返金`,
          Number(purchase?.user_id ?? listing.buyer_id ?? 0) || undefined,
          listingId
        );
        clawedBack += 1;
      } else {
        console.warn(`[Handles] seller ${creditedUserId} no longer exists; skipping clawback for listing ${listingId}`);
      }
    }

    db.run(
      `UPDATE handle_listings
       SET status = 'active', buyer_id = NULL, updated_at = datetime('now')
       WHERE id = ? AND status = 'processing'`,
      [listingId]
    );
    recovered += 1;
  }

  if (recovered > 0) {
    await saveDb();
    console.log(
      `[Handles] recovered ${recovered} processing listing(s): refunded=${refunded} clawedBack=${clawedBack}`
    );
  }

  return { recovered, refunded, clawedBack };
}
