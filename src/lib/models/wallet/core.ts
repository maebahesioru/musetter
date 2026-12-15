/**
 * ウォレット基本操作
 */

import { getDb, saveDb } from '../../db';
import { COIN_REWARDS, ECONOMY_CONFIG, TRANSACTION_TYPES } from '../../db/schema-economy';
import { Wallet, Transaction } from './types';
import { toDbFormat } from '../../utils/date';

// ウォレット取得または作成
export async function getOrCreateWallet(userId: number): Promise<Wallet> {
  const db = await getDb();
  
  const existing = db.exec(`SELECT * FROM wallets WHERE user_id = ?`, [userId]);
  if (existing.length > 0 && existing[0].values.length > 0) {
    const row = existing[0].values[0];
    const cols = existing[0].columns;
    const wallet: Record<string, unknown> = {};
    cols.forEach((col, i) => wallet[col] = row[i]);
    return wallet as unknown as Wallet;
  }

  // 登録ボーナスは送金不可残高として付与する（複垢ファーミング封じ）
  db.run(
    `INSERT OR IGNORE INTO wallets (user_id, balance, locked_balance, total_earned) VALUES (?, ?, ?, ?)`,
    [userId, COIN_REWARDS.SIGNUP_BONUS, COIN_REWARDS.SIGNUP_BONUS, COIN_REWARDS.SIGNUP_BONUS]
  );
  
  const walletCreated = db.getRowsModified() > 0;

  const newWallet = db.exec(`SELECT * FROM wallets WHERE user_id = ?`, [userId]);
  const row = newWallet[0].values[0];
  const cols = newWallet[0].columns;
  const wallet: Record<string, unknown> = {};
  cols.forEach((col, i) => wallet[col] = row[i]);

  if (walletCreated) {
    await addTransaction(userId, TRANSACTION_TYPES.SIGNUP_BONUS, COIN_REWARDS.SIGNUP_BONUS, 
      wallet.balance as number, '新規登録ボーナス');
  }
  
  await saveDb();
  return wallet as unknown as Wallet;
}

// 残高取得
export async function getBalance(userId: number): Promise<number> {
  const wallet = await getOrCreateWallet(userId);
  return wallet.balance;
}

// 取引記録追加
export async function addTransaction(
  userId: number,
  type: string,
  amount: number,
  balanceAfter: number,
  description: string,
  relatedUserId?: number,
  relatedPostId?: number
): Promise<void> {
  const db = await getDb();
  db.run(
    `INSERT INTO transactions (user_id, type, amount, balance_after, description, related_user_id, related_post_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, type, amount, balanceAfter, description, relatedUserId || null, relatedPostId || null]
  );
}


// コイン追加
export async function addCoins(
  userId: number,
  amount: number,
  type: string,
  description: string,
  relatedUserId?: number,
  relatedPostId?: number,
  opts?: { locked?: boolean }
): Promise<Wallet> {
  const db = await getDb();
  const walletBefore = await getOrCreateWallet(userId);

  // インフレ対策（第2弾）: 人気層の発行だけを締める日次合計上限。
  // エンゲージメント受領は合計30/日（第3弾）、自己発行は合計40/日まで。
  // 軽・標準層は通常この水準に達しないため影響しない。上限超過分は発行しない。
  const engagementTypes = [
    TRANSACTION_TYPES.LIKE_REWARD,
    TRANSACTION_TYPES.RETWEET_REWARD,
    TRANSACTION_TYPES.COMMENT_REWARD,
    TRANSACTION_TYPES.FOLLOW_REWARD,
  ];
  const selfTypes = [
    TRANSACTION_TYPES.POST_REWARD,
    TRANSACTION_TYPES.FIRST_POST_BONUS,
    TRANSACTION_TYPES.POLL_CREATED_REWARD,
    TRANSACTION_TYPES.POLL_VOTE_REWARD,
    TRANSACTION_TYPES.BOOKMARK_REWARD,
    TRANSACTION_TYPES.SHARE_REWARD,
    TRANSACTION_TYPES.FOLLOWING_REWARD,
  ];
  const capTypes = engagementTypes.includes(type as never)
    ? { types: engagementTypes, cap: ECONOMY_CONFIG.ENGAGEMENT_DAILY_CAP }
    : selfTypes.includes(type as never)
      ? { types: selfTypes, cap: ECONOMY_CONFIG.SELF_ISSUANCE_DAILY_CAP }
      : null;
  if (capTypes && amount > 0) {
    const now = new Date();
    const jstNow = new Date(now.getTime() + 9 * 60 * 60 * 1000);
    const todayStr = jstNow.toISOString().split('T')[0];
    const todayStartUTC = toDbFormat(new Date(todayStr + 'T00:00:00+09:00'));
    const todayEndUTC = toDbFormat(new Date(todayStr + 'T23:59:59+09:00'));
    const q = db.exec(
      `SELECT COALESCE(SUM(amount),0) FROM transactions
       WHERE user_id = ? AND amount > 0 AND created_at >= ? AND created_at <= ?
       AND type IN (${capTypes.types.map(() => '?').join(',')})`,
      [userId, todayStartUTC, todayEndUTC, ...capTypes.types]
    );
    const usedToday = q.length ? Number(q[0].values[0][0]) : 0;
    const remaining = capTypes.cap - usedToday;
    if (remaining <= 0) return walletBefore;
    amount = Math.min(amount, remaining);
  }

  // 残高は絶対値ではなく差分で更新する（並行リクエストでの更新消失を防ぐ）
  db.run(
    `UPDATE wallets SET balance = balance + ?, locked_balance = COALESCE(locked_balance,0) + ?, total_earned = total_earned + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
    [amount, opts?.locked ? amount : 0, amount, userId]
  );
  const updated = db.exec(`SELECT * FROM wallets WHERE user_id = ?`, [userId]);
  const cols = updated[0].columns;
  const walletObj: Record<string, unknown> = {};
  cols.forEach((col, i) => walletObj[col] = updated[0].values[0][i]);

  try {
    await addTransaction(userId, type, amount, Number(walletObj.balance), description, relatedUserId, relatedPostId);
  } catch (error) {
    db.run(
      `UPDATE wallets SET balance = balance - ?, locked_balance = MAX(COALESCE(locked_balance,0) - ?, 0), total_earned = total_earned - ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
      [amount, opts?.locked ? amount : 0, amount, userId]
    );
    await saveDb();
    throw error;
  }
  await saveDb();

  return walletObj as unknown as Wallet;
}

// コイン消費
export async function spendCoins(
  userId: number,
  amount: number,
  type: string,
  description: string,
  relatedUserId?: number,
  relatedPostId?: number,
  opts?: { unlockedOnly?: boolean }
): Promise<{ success: boolean; wallet?: Wallet; error?: string; lockedSpent?: number }> {
  const db = await getDb();
  const before = await getOrCreateWallet(userId);
  const lockedBefore = Number(before.locked_balance ?? 0);

  // 残高チェックと減算を1つの条件付き UPDATE で原子的に行う。
  // getRowsModified() は saveDb（db.export）で 0 にリセットされるため、RETURNING で成否を受け取る。
  // 通常消費（ショップ・広告）は送金不可残高から先に使う。unlockedOnly（ベット・ギフト・
  // ガチャ・ハンドル購入）は送金可残高だけを使い、自己発行分の換金を封じる。
  const deducted = opts?.unlockedOnly
    ? db.exec(
        `UPDATE wallets SET balance = balance - ?, total_spent = total_spent + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND balance - COALESCE(locked_balance,0) >= ? RETURNING user_id`,
        [amount, amount, userId, amount]
      )
    : db.exec(
        `UPDATE wallets SET balance = balance - ?, locked_balance = MAX(COALESCE(locked_balance,0) - ?, 0), total_spent = total_spent + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND balance >= ? RETURNING user_id`,
        [amount, amount, amount, userId, amount]
      );
  if (deducted.length === 0 || deducted[0].values.length === 0) {
    return {
      success: false,
      error: opts?.unlockedOnly
        ? '送金可残高が不足しています（登録・デイリー等の自己発行分は送金・ベット・ギフト・ガチャには使えません）'
        : '残高が不足しています',
    };
  }
  const lockedSpent = opts?.unlockedOnly ? 0 : Math.min(lockedBefore, amount);

  const updated = db.exec(`SELECT * FROM wallets WHERE user_id = ?`, [userId]);
  const cols = updated[0].columns;
  const walletObj: Record<string, unknown> = {};
  cols.forEach((col, i) => walletObj[col] = updated[0].values[0][i]);

  try {
    await addTransaction(userId, type, -amount, Number(walletObj.balance), description, relatedUserId, relatedPostId);
  } catch (error) {
    db.run(
      `UPDATE wallets SET balance = balance + ?, locked_balance = COALESCE(locked_balance,0) + ?, total_spent = total_spent - ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
      [amount, lockedSpent, amount, userId]
    );
    await saveDb();
    throw error;
  }
  await saveDb();

  return { success: true, wallet: walletObj as unknown as Wallet, lockedSpent };
}

// 消費失敗時の返金（残高を戻し、total_spent も減算する）
export async function refundSpentCoins(
  userId: number,
  amount: number,
  type: string,
  description: string,
  relatedUserId?: number,
  relatedPostId?: number,
  opts?: { lockedAmount?: number }
): Promise<Wallet> {
  const db = await getDb();
  await getOrCreateWallet(userId);
  // 消費時に送金不可残高から使った分は、返金でも送金不可に戻す（失敗経由の換金封じ）
  const lockedAmount = Math.max(0, Math.min(amount, opts?.lockedAmount ?? 0));

  db.run(
    `UPDATE wallets SET balance = balance + ?, locked_balance = COALESCE(locked_balance,0) + ?, total_spent = total_spent - ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
    [amount, lockedAmount, amount, userId]
  );
  const updated = db.exec(`SELECT * FROM wallets WHERE user_id = ?`, [userId]);
  const cols = updated[0].columns;
  const walletObj: Record<string, unknown> = {};
  cols.forEach((col, i) => walletObj[col] = updated[0].values[0][i]);

  try {
    await addTransaction(userId, type, amount, Number(walletObj.balance), description, relatedUserId, relatedPostId);
  } catch (error) {
    db.run(
      `UPDATE wallets SET balance = balance - ?, locked_balance = MAX(COALESCE(locked_balance,0) - ?, 0), total_spent = total_spent + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
      [amount, lockedAmount, amount, userId]
    );
    await saveDb();
    throw error;
  }
  await saveDb();

  return walletObj as unknown as Wallet;
}

// 付与済みコインの取り消し（返金・ロールバック用。残高と total_earned を同時に戻す）
export async function reverseEarnedCoins(
  userId: number,
  amount: number,
  type: string,
  description: string,
  relatedUserId?: number,
  relatedPostId?: number
): Promise<Wallet> {
  const db = await getDb();
  await getOrCreateWallet(userId);

  db.run(
    `UPDATE wallets SET balance = balance - ?, total_earned = total_earned - ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
    [amount, amount, userId]
  );
  const updated = db.exec(`SELECT * FROM wallets WHERE user_id = ?`, [userId]);
  const cols = updated[0].columns;
  const walletObj: Record<string, unknown> = {};
  cols.forEach((col, i) => walletObj[col] = updated[0].values[0][i]);

  try {
    await addTransaction(userId, type, -amount, Number(walletObj.balance), description, relatedUserId, relatedPostId);
  } catch (error) {
    db.run(
      `UPDATE wallets SET balance = balance + ?, total_earned = total_earned + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
      [amount, amount, userId]
    );
    await saveDb();
    throw error;
  }
  await saveDb();

  return walletObj as unknown as Wallet;
}

// 取引履歴取得
export async function getTransactions(userId: number, limit = 50, offset = 0): Promise<Transaction[]> {
  const db = await getDb();
  const result = db.exec(
    `SELECT t.*, u.username as related_username, u.display_name as related_display_name
     FROM transactions t
     LEFT JOIN users u ON t.related_user_id = u.id
     WHERE t.user_id = ?
     ORDER BY t.created_at DESC, t.id DESC
     LIMIT ? OFFSET ?`,
    [userId, limit, offset]
  );
  
  if (result.length === 0) return [];
  
  return result[0].values.map(row => {
    const obj: Record<string, unknown> = {};
    result[0].columns.forEach((col, i) => obj[col] = row[i]);
    return obj as unknown as Transaction;
  });
}

// ランキング取得
export async function getWalletRanking(limit = 10, offset = 0): Promise<Array<Wallet & { username: string; display_name: string; avatar_url: string }>> {
  const db = await getDb();
  const result = db.exec(
    `SELECT w.*, u.username, u.display_name, u.avatar_url
     FROM wallets w
     JOIN users u ON w.user_id = u.id
     ORDER BY w.balance DESC, w.user_id ASC
     LIMIT ? OFFSET ?`,
    [limit, offset]
  );
  
  if (result.length === 0) return [];
  
  return result[0].values.map(row => {
    const obj: Record<string, unknown> = {};
    result[0].columns.forEach((col, i) => obj[col] = row[i]);
    return obj as unknown as Wallet & { username: string; display_name: string; avatar_url: string };
  });
}

// 今日の特定タイプの報酬回数を取得（日次制限用）
export async function getTodayRewardCount(userId: number, type: string, relatedUserId?: number): Promise<number> {
  const db = await getDb();
  // JST（UTC+9）で今日の開始時刻と終了時刻を計算
  const now = new Date();
  const jstOffset = 9 * 60 * 60 * 1000;
  const jstNow = new Date(now.getTime() + jstOffset);
  const todayStr = jstNow.toISOString().split('T')[0];
  
  // JSTの今日の開始〜終了を「UTC naive（YYYY-MM-DD HH:MM:SS）」で渡す。
  // transactions.created_at は CURRENT_TIMESTAMP の UTC naive なので、
  // ここで toISOString()（...T...Z）を渡すと文字列比較が ' ' < 'T' になり
  // 日次上限の窓が最大9時間ずれる。
  const todayStartUTC = toDbFormat(new Date(todayStr + 'T00:00:00+09:00'));
  const todayEndUTC = toDbFormat(new Date(todayStr + 'T23:59:59+09:00'));
  
  const relatedFilter = relatedUserId !== undefined ? ' AND related_user_id = ?' : '';
  const params: (number | string)[] = [userId, type, todayStartUTC, todayEndUTC];
  if (relatedUserId !== undefined) params.push(relatedUserId);
  const result = db.exec(
    `SELECT COUNT(*) as count FROM transactions
     WHERE user_id = ? AND type = ? AND amount > 0
     AND created_at >= ? AND created_at <= ?${relatedFilter}`,
    params
  );
  
  if (result.length === 0 || result[0].values.length === 0) return 0;
  return result[0].values[0][0] as number;
}

// 特定の報酬を既に受け取ったかチェック（フォロー報酬の重複防止など）
export async function hasReceivedReward(
  userId: number,
  type: string,
  relatedUserId?: number,
  relatedPostId?: number
): Promise<boolean> {
  const db = await getDb();
  
  let query = `SELECT id FROM transactions WHERE user_id = ? AND type = ?`;
  const params: (number | string)[] = [userId, type];
  
  if (relatedUserId !== undefined) {
    query += ` AND related_user_id = ?`;
    params.push(relatedUserId);
  }
  
  if (relatedPostId !== undefined) {
    query += ` AND related_post_id = ?`;
    params.push(relatedPostId);
  }
  
  query += ` LIMIT 1`;
  
  const result = db.exec(query, params);
  return result.length > 0 && result[0].values.length > 0;
}

// コイン没収（管理者用）
export async function confiscateCoins(
  userId: number, 
  amount: number, 
  description: string
): Promise<{ success: boolean; wallet?: Wallet; error?: string }> {
  const db = await getDb();
  const wallet = await getOrCreateWallet(userId);
  
  // 没収額が残高を超える場合は全額没収
  const actualAmount = Math.min(amount, wallet.balance);
  
  if (actualAmount <= 0) {
    return { success: false, error: '没収するコインがありません' };
  }
  
  const newBalance = wallet.balance - actualAmount;
  
  // 絶対値で上書きすると同時更新を取りこぼすうえ累計消費が台帳とずれるため、差分更新にする
  db.run(
    `UPDATE wallets SET balance = balance - ?, locked_balance = MIN(COALESCE(locked_balance,0), balance - ?), total_spent = total_spent + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
    [actualAmount, actualAmount, actualAmount, userId]
  );

  await addTransaction(userId, TRANSACTION_TYPES.ADMIN_CONFISCATE, -actualAmount, newBalance, description);
  await saveDb();
  
  return { 
    success: true, 
    wallet: { ...wallet, balance: newBalance },
  };
}
