import type { Database } from "sql.js";

/**
 * active ベットの返金（同期版）。
 * 投稿削除・アカウント削除の同期パージ処理から呼ぶため、wallet の
 * 非同期APIではなく db を直接更新する。status を 'refunded' に奪取してから
 * 返金するので二重返金しない。保存（saveDb）は呼び出し側が行う。
 */
export function refundActiveBetsSync(
  db: Database,
  whereSql: string,
  params: (number | string)[],
  excludeUserId?: number,
  reason = "投稿削除に伴うベット返金"
): number {
  let rows: unknown[][] = [];
  try {
    const r = db.exec(
      `SELECT id, user_id, post_id, amount FROM bets WHERE status IN ('active', 'settling') AND (${whereSql})`,
      params as never[]
    );
    rows = r.length ? r[0].values : [];
  } catch {
    return 0; // bets テーブル未作成など
  }
  let refunded = 0;
  for (const row of rows) {
    const betId = Number(row[0]);
    const bettorId = Number(row[1]);
    const postId = Number(row[2]);
    const amount = Number(row[3]);
    if (!Number.isInteger(betId) || !Number.isInteger(bettorId) || amount <= 0) continue;
    const claimed = db.exec(
      "UPDATE bets SET status = 'refunded', payout = ?, settled_at = CURRENT_TIMESTAMP WHERE id = ? AND status IN ('active', 'settling') RETURNING id",
      [amount, betId]
    );
    if (!claimed.length || !claimed[0].values.length) continue;
    if (excludeUserId !== undefined && bettorId === excludeUserId) continue; // 削除される本人への返金は不要
    try {
      db.run("INSERT OR IGNORE INTO wallets (user_id, balance, total_earned, total_spent) VALUES (?, 0, 0, 0)", [bettorId]);
      db.run(
        "UPDATE wallets SET balance = balance + ?, total_spent = total_spent - ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?",
        [amount, amount, bettorId]
      );
      const bal = db.exec("SELECT balance FROM wallets WHERE user_id = ?", [bettorId]);
      const balanceAfter = bal.length && bal[0].values.length ? Number(bal[0].values[0][0]) : amount;
      db.run(
        "INSERT INTO transactions (user_id, type, amount, balance_after, description, related_post_id) VALUES (?, 'bet_refund', ?, ?, ?, ?)",
        [bettorId, amount, balanceAfter, `${reason}: ${amount}MSC bet#${betId}`, postId]
      );
      refunded++;
    } catch (e) {
      console.error("[Bets] refund failed", { betId, bettorId }, e);
    }
  }
  return refunded;
}
