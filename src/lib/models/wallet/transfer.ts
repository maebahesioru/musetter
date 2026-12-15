/**
 * 送金・チップ機能
 */

import { getDb, saveDb } from '../../db';
import { COIN_REWARDS, ECONOMY_CONFIG, TRANSACTION_TYPES } from '../../db/schema-economy';
import { getOrCreateWallet } from './core';

type CoinTransferOptions = {
  senderId: number;
  receiverId: number;
  amount: number;
  senderType: string;
  receiverType: string;
  senderDescription: string;
  receiverDescription: string;
  relatedPostId?: number;
  kind: 'transfer' | 'tip';
  idempotencyKey?: string;
  message?: string | null;
  insertSql: string;
  insertParams: (string | number | null)[];
  failureMessage: string;
};

export type CoinTransferResult = {
  success: boolean;
  error?: string;
  duplicate?: boolean;
  conflict?: boolean;
  fee?: number;
  net_amount?: number;
};

/**
 * 送金者からの減算・受取者への加算・取引履歴・送金/チップ行を
 * 1つの SQLite トランザクションにまとめる。
 * 途中で失敗した場合は ROLLBACK し、片側だけ残高が動く経路を塞ぐ。
 * idempotencyKey が指定された場合は、同じキーの再送を1回だけ実行する。
 */
async function executeCoinTransfer(options: CoinTransferOptions): Promise<CoinTransferResult> {
  const {
    senderId,
    receiverId,
    amount,
    senderType,
    receiverType,
    senderDescription,
    receiverDescription,
    relatedPostId,
    kind,
    idempotencyKey,
    message,
    insertSql,
    insertParams,
    failureMessage,
  } = options;

  const db = await getDb();
  // メール確認が済むまで送金・チップはできない（検証前の使い捨てアカウントからの送金防止）
  // あわせて作成7日未満のアカウントも送金不可（複垢ファーミング封じ）
  const senderVerified = db.exec(
    `SELECT email_verified, created_at <= datetime('now', ?) FROM users WHERE id = ?`,
    [`-${ECONOMY_CONFIG.TRANSFER_UNLOCK_DAYS} days`, senderId]
  );
  if (senderVerified.length === 0 || senderVerified[0].values.length === 0 || senderVerified[0].values[0][0] !== 1) {
    return { success: false, error: kind === 'tip' ? 'メールアドレスの確認が完了するまでチップを送ることはできません' : 'メールアドレスの確認が完了するまでコインを送ることはできません' };
  }
  if (senderVerified[0].values[0][1] !== 1) {
    return { success: false, error: `アカウント作成から${ECONOMY_CONFIG.TRANSFER_UNLOCK_DAYS}日間は送金・チップできません` };
  }
  // 手数料（燃焼）: 受取額から差し引く
  const fee = amount < ECONOMY_CONFIG.TRANSFER_FEE_EXEMPT_BELOW ? 0 : Math.floor((amount * ECONOMY_CONFIG.TRANSFER_FEE_PERCENT) / 100);
  const netAmount = amount - fee;
  // getOrCreateWallet は内部で saveDb を呼ぶため、トランザクション開始前に済ませる。
  await getOrCreateWallet(senderId);
  await getOrCreateWallet(receiverId);

  // 同じキーが既に記録されている場合の結果を返す。
  // 同一内容なら成功の再送、内容が違えば conflict として扱う。
  const findIdempotentResult = (): CoinTransferResult | null => {
    if (!idempotencyKey) return null;
    const existing = db.exec(
      `SELECT kind, receiver_id, amount, related_post_id, message
       FROM coin_transfer_idempotency
       WHERE sender_id = ? AND idempotency_key = ?`,
      [senderId, idempotencyKey]
    );
    if (existing.length === 0 || existing[0].values.length === 0) return null;

    const row = existing[0].values[0];
    const existingPostId = row[3] === null ? null : Number(row[3]);
    const existingMessage = row[4] === null ? null : String(row[4]);
    const sameRequest =
      row[0] === kind &&
      Number(row[1]) === receiverId &&
      Number(row[2]) === amount &&
      existingPostId === (relatedPostId ?? null) &&
      existingMessage === (message ?? null);

    if (sameRequest) return { success: true, duplicate: true };
    return {
      success: false,
      conflict: true,
      error: '同じ冪等キーが別の送金内容で使用されています',
    };
  };

  let inTransaction = false;
  try {
    db.exec('BEGIN IMMEDIATE');
    inTransaction = true;

    const existingResult = findIdempotentResult();
    if (existingResult) {
      db.exec('ROLLBACK');
      inTransaction = false;
      return existingResult;
    }

    if (idempotencyKey) {
      db.run(
        `INSERT INTO coin_transfer_idempotency
           (sender_id, idempotency_key, kind, receiver_id, amount, related_post_id, message)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [senderId, idempotencyKey, kind, receiverId, amount, relatedPostId ?? null, message ?? null]
      );
    }

    // 送金不可残高（自己発行分）は送れない
    const debited = db.exec(
      `UPDATE wallets SET balance = balance - ?, total_spent = total_spent + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND balance - COALESCE(locked_balance,0) >= ? RETURNING balance`,
      [amount, amount, senderId, amount]
    );
    if (debited.length === 0 || debited[0].values.length === 0) {
      db.exec('ROLLBACK');
      inTransaction = false;
      return { success: false, error: '送金可残高が不足しています（登録・デイリー等の自己発行分は送金できません）' };
    }
    const senderBalanceAfter = Number(debited[0].values[0][0]);

    const credited = db.exec(
      `UPDATE wallets SET balance = balance + ?, total_earned = total_earned + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? RETURNING balance`,
      [netAmount, netAmount, receiverId]
    );
    if (credited.length === 0 || credited[0].values.length === 0) {
      throw new Error('受取ウォレットの更新に失敗しました');
    }
    const receiverBalanceAfter = Number(credited[0].values[0][0]);

    db.run(
      `INSERT INTO transactions (user_id, type, amount, balance_after, description, related_user_id, related_post_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [senderId, senderType, -amount, senderBalanceAfter, senderDescription, receiverId, relatedPostId ?? null]
    );
    db.run(
      `INSERT INTO transactions (user_id, type, amount, balance_after, description, related_user_id, related_post_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [receiverId, receiverType, netAmount, receiverBalanceAfter, fee > 0 ? `${receiverDescription}（手数料${fee}MSC差引）` : receiverDescription, senderId, relatedPostId ?? null]
    );
    db.run(insertSql, [...insertParams, fee]);

    db.exec('COMMIT');
    inTransaction = false;
    // COMMIT 後は送金が成立している。ここで saveDb が失敗しても「返金された」と
    // 返すと利用者は二重送金を試みるため、成功として返しつつ永続化失敗だけ記録する。
    try {
      await saveDb();
    } catch (saveError) {
      console.error('executeCoinTransfer saveDb error (committed in memory):', saveError);
    }
    return { success: true, fee, net_amount: netAmount };
  } catch (error) {
    if (inTransaction) {
      try {
        db.exec('ROLLBACK');
      } catch (rollbackError) {
        console.error('executeCoinTransfer rollback error:', rollbackError);
      }
    }

    // 別経路が同じキーを先に挿入した場合（UNIQUE 制約）は、既存行を読んで
    // 同一内容なら成功の再送として返す。
    const errorText = error instanceof Error ? error.message : String(error);
    if (idempotencyKey && errorText.includes('UNIQUE constraint failed: coin_transfer_idempotency')) {
      const racedResult = findIdempotentResult();
      if (racedResult) return racedResult;
    }

    console.error('executeCoinTransfer error:', error);
    return { success: false, error: failureMessage };
  }
}

// 送金
export async function transferCoins(
  senderId: number,
  receiverId: number,
  amount: number,
  message?: string,
  idempotencyKey?: string
): Promise<CoinTransferResult> {
  if (amount < COIN_REWARDS.MIN_TRANSFER || amount > COIN_REWARDS.MAX_TRANSFER) {
    return { success: false, error: `送金額は${COIN_REWARDS.MIN_TRANSFER}〜${COIN_REWARDS.MAX_TRANSFER}コインの範囲で指定してください` };
  }
  
  if (senderId === receiverId) {
    return { success: false, error: '自分自身には送金できません' };
  }

  return executeCoinTransfer({
    senderId,
    receiverId,
    amount,
    senderType: TRANSACTION_TYPES.TRANSFER_SENT,
    receiverType: TRANSACTION_TYPES.TRANSFER_RECEIVED,
    senderDescription: `送金: ${amount}ムセコイン`,
    receiverDescription: `受取: ${amount}ムセコイン`,
    kind: 'transfer',
    idempotencyKey,
    message: message || null,
    insertSql: `INSERT INTO transfers (sender_id, receiver_id, amount, message, fee) VALUES (?, ?, ?, ?, ?)`,
    insertParams: [senderId, receiverId, amount, message || null],
    failureMessage: '送金処理に失敗しました。コインは返金されました',
  });
}

// チップ（投げ銭）
export async function sendTip(
  senderId: number,
  receiverId: number,
  postId: number | null,
  amount: number,
  message?: string,
  idempotencyKey?: string
): Promise<CoinTransferResult> {
  if (amount < COIN_REWARDS.MIN_TIP || amount > COIN_REWARDS.MAX_TIP) {
    return { success: false, error: `チップは${COIN_REWARDS.MIN_TIP}〜${COIN_REWARDS.MAX_TIP}コインの範囲で指定してください` };
  }
  
  if (senderId === receiverId) {
    return { success: false, error: '自分自身にはチップを送れません' };
  }

  return executeCoinTransfer({
    senderId,
    receiverId,
    amount,
    senderType: TRANSACTION_TYPES.TIP_SENT,
    receiverType: TRANSACTION_TYPES.TIP_RECEIVED,
    senderDescription: `チップ送信: ${amount}ムセコイン`,
    receiverDescription: `チップ受取: ${amount}ムセコイン`,
    relatedPostId: postId || undefined,
    kind: 'tip',
    idempotencyKey,
    message: message || null,
    insertSql: `INSERT INTO tips (sender_id, receiver_id, post_id, amount, message, fee) VALUES (?, ?, ?, ?, ?, ?)`,
    insertParams: [senderId, receiverId, postId, amount, message || null],
    failureMessage: 'チップ処理に失敗しました。コインは返金されました',
  });
}
