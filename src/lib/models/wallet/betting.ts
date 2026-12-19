/**
 * ベット機能
 */

import { getDb, saveDb } from '../../db';
import { acquireKeyedLock } from '../../locks';
import { Bet, BetWithDetails } from './types';
import { addCoins, refundSpentCoins, spendCoins } from './core';
import { createNotification } from '../notification';

// ベットが進行中の投稿かどうか（いいね数が賭けの判定材料になるため、賭けた本人のいいね操作を禁止する）
export async function hasActiveBetOnPost(userId: number, postId: number): Promise<boolean> {
  if (!Number.isInteger(userId) || !Number.isInteger(postId)) return false;
  const db = await getDb();
  const result = db.exec(
    "SELECT 1 FROM bets WHERE user_id = ? AND post_id = ? AND status IN ('active', 'settling') LIMIT 1",
    [userId, postId]
  );
  return result.length > 0 && result[0].values.length > 0;
}

// ベットを作成
export async function placeBet(
  userId: number,
  postId: number,
  amount: number,
  targetLikes: number,
  multiplier: number
): Promise<{ success: boolean; bet?: Bet; error?: string }> {
  // 同一ユーザー・同一投稿への同時ベットを直列化し、二重課金と active 重複を防ぐ
  const release = await acquireKeyedLock(`bet:${userId}:${postId}`);
  try {
    const { BET_CONFIG, TRANSACTION_TYPES } = await import('../../db/schema-economy');

    if (
      !Number.isInteger(userId) ||
      !Number.isInteger(postId) ||
      !Number.isInteger(amount) ||
      !Number.isInteger(targetLikes) ||
      !Number.isFinite(multiplier)
    ) {
      return { success: false, error: '無効なベット条件です' };
    }

    const tier = BET_CONFIG.TIERS.find(t => t.likes === targetLikes && t.multiplier === multiplier);
    if (!tier) {
      return { success: false, error: '無効なベット条件です' };
    }

    if (amount < BET_CONFIG.MIN_BET || amount > BET_CONFIG.MAX_BET) {
      return { success: false, error: `ベット額は${BET_CONFIG.MIN_BET}〜${BET_CONFIG.MAX_BET}コインの範囲で指定してください` };
    }

    const db = await getDb();

    // メール確認が済むまでベットできない（検証前の使い捨てアカウントからのベット防止）
    // あわせて作成7日未満のアカウントもベット不可（複垢ファーミング封じ）
    const { ECONOMY_CONFIG } = await import('../../db/schema-economy');
    const verifiedResult = db.exec(
      `SELECT email_verified, created_at <= datetime('now', ?) FROM users WHERE id = ?`,
      [`-${ECONOMY_CONFIG.TRANSFER_UNLOCK_DAYS} days`, userId]
    );
    if (verifiedResult.length === 0 || verifiedResult[0].values.length === 0 || verifiedResult[0].values[0][0] !== 1) {
      return { success: false, error: 'メールアドレスの確認が完了するまでベットできません' };
    }
    if (verifiedResult[0].values[0][1] !== 1) {
      return { success: false, error: `アカウント作成から${ECONOMY_CONFIG.TRANSFER_UNLOCK_DAYS}日間はベットできません` };
    }

    const postResult = db.exec(`SELECT user_id, likes_count FROM posts WHERE id = ?`, [postId]);
    if (postResult.length === 0 || postResult[0].values.length === 0) {
      return { success: false, error: '投稿が見つかりません' };
    }

    const postOwnerId = postResult[0].values[0][0] as number;
    if (postOwnerId === userId) {
      return { success: false, error: '自分の投稿にはベットできません' };
    }

    // 現在いいね数が目標の50%以上だと終盤のほぼ必勝ベットになるため拒否する（インフレ封じ）
    const currentLikes = (postResult[0].values[0][1] as number) || 0;
    if (currentLikes >= targetLikes * BET_CONFIG.MAX_PROGRESS_RATIO) {
      return { success: false, error: '既に目標の半分以上のいいねが付いている投稿にはベットできません' };
    }

    const existingBet = db.exec(
      `SELECT id FROM bets WHERE user_id = ? AND post_id = ? AND status IN ('active', 'settling')`,
      [userId, postId]
    );
    if (existingBet.length > 0 && existingBet[0].values.length > 0) {
      return { success: false, error: 'この投稿には既にベットしています' };
    }

    const spendResult = await spendCoins(
      userId, amount, TRANSACTION_TYPES.BET_PLACED,
      `ベット: ${amount}MSC (目標${targetLikes}いいね)`, undefined, postId,
      { unlockedOnly: true }
    );

    if (!spendResult.success) {
      return { success: false, error: spendResult.error };
    }

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + BET_CONFIG.DURATION_HOURS);

    try {
      db.run(
        `INSERT INTO bets (user_id, post_id, amount, target_likes, multiplier, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [userId, postId, amount, targetLikes, multiplier, expiresAt.toISOString()]
      );
    } catch (insertError) {
      console.error('Bet insert error:', insertError);
      let refunded = false;
      try {
        await refundSpentCoins(
          userId, amount, TRANSACTION_TYPES.BET_REFUND,
          `ベット登録失敗の返金: ${amount}MSC`, undefined, postId
        );
        refunded = true;
      } catch (refundError) {
        console.error('Bet refund error:', refundError);
      }
      return {
        success: false,
        error: refunded
          ? 'ベットの登録に失敗しました。コインは返金されました'
          : '返金処理に失敗しました。管理者にお問い合わせください'
      };
    }

    await saveDb();

    const newBet = db.exec(`SELECT * FROM bets WHERE user_id = ? AND post_id = ? ORDER BY id DESC LIMIT 1`, [userId, postId]);
    if (newBet.length > 0 && newBet[0].values.length > 0) {
      const row = newBet[0].values[0];
      const cols = newBet[0].columns;
      const bet: Record<string, unknown> = {};
      cols.forEach((col, i) => bet[col] = row[i]);
      return { success: true, bet: bet as unknown as Bet };
    }

    return { success: true };
  } finally {
    release();
  }
}

// ベットを精算
export async function settleBets(): Promise<{ settled: number; won: number; lost: number }> {
  const release = await acquireKeyedLock('bets:settle');
  try {
  const { TRANSACTION_TYPES } = await import('../../db/schema-economy');
  const db = await getDb();
  
  let settled = 0, won = 0, lost = 0;
  let recovered = false;

  // 支払い済みなのに settling のまま残ったベットを取引記録から回収する。
  // 勝ち取引の description に bet#<id> を含めることで、同一投稿への別ベットの入金と区別する。
  const settlingBets = db.exec(`SELECT * FROM bets WHERE status = 'settling'`);
  if (settlingBets.length > 0) {
    for (const row of settlingBets[0].values) {
      const cols = settlingBets[0].columns;
      const bet: Record<string, unknown> = {};
      cols.forEach((col, i) => bet[col] = row[i]);
      const betId = bet.id as number;
      const payout = Math.floor((bet.amount as number) * (bet.multiplier as number));
      const payoutTx = db.exec(
        `SELECT id FROM transactions WHERE user_id = ? AND type = ? AND related_post_id = ? AND description LIKE ? LIMIT 1`,
        [bet.user_id as number, TRANSACTION_TYPES.BET_WON, bet.post_id as number, `%bet#${betId} %`]
      );
      if (payoutTx.length > 0 && payoutTx[0].values.length > 0) {
        db.run(`UPDATE bets SET status = 'won', payout = ?, settled_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'settling'`, [payout, betId]);
        won++;
        settled++;
        recovered = true;
        await createNotification(Number(bet.user_id), Number(bet.user_id), 'bet_result', Number(bet.post_id), undefined,
          { allowSelf: true, data: { bet_id: betId, status: 'won', payout, amount: Number(bet.amount), target_likes: Number(bet.target_likes) } });
      } else {
        db.run(`UPDATE bets SET status = 'active' WHERE id = ? AND status = 'settling'`, [betId]);
        recovered = true;
      }
    }
    if (recovered) await saveDb();
  }
  
  // 精算のいいね集計は、ベット時点で作成7日以上かつメール確認済みのアカウントの
  // いいねだけを数える（複垢を作っていいねを水増しして勝つSybil封じ。
  // ベット資格と同じ条件に揃える。本人のいいねも数えない）
  const activeBets = db.exec(`
    SELECT b.*,
      (SELECT COUNT(*) FROM likes l
         JOIN users lu ON lu.id = l.user_id
        WHERE l.post_id = b.post_id
          AND datetime(l.created_at) <= datetime(b.expires_at)
          AND l.user_id != b.user_id
          AND lu.email_verified = 1
          AND datetime(lu.created_at) <= datetime(b.created_at, '-7 days')) AS likes_count
    FROM bets b
    JOIN posts p ON b.post_id = p.id
    WHERE b.status = 'active' AND datetime(b.expires_at) <= datetime('now')
  `);
  
  if (activeBets.length === 0 || activeBets[0].values.length === 0) {
    return { settled, won, lost };
  }
  
  for (const row of activeBets[0].values) {
    const cols = activeBets[0].columns;
    const bet: Record<string, unknown> = {};
    cols.forEach((col, i) => bet[col] = row[i]);
    
    const betId = bet.id as number;
    const userId = bet.user_id as number;
    const amount = bet.amount as number;
    const targetLikes = bet.target_likes as number;
    const multiplier = bet.multiplier as number;
    const likesCount = bet.likes_count as number;
    const postId = bet.post_id as number;
    
    // 精算の二重実行を防ぐため、先に active→settling を原子的に奪取する
    // getRowsModified() は saveDb（db.export）で 0 にリセットされるため RETURNING で奪取の成否を判定する
    const claimed = db.exec(`UPDATE bets SET status = 'settling' WHERE id = ? AND status = 'active' RETURNING id`, [betId]);
    if (claimed.length === 0 || claimed[0].values.length !== 1) continue;

    let payout = 0;
    try {
    if (likesCount >= targetLikes) {
      payout = Math.floor(amount * multiplier);
      await addCoins(userId, payout, TRANSACTION_TYPES.BET_WON, 
        `ベット勝利！ bet#${betId} ${amount}MSC → ${payout}MSC (${multiplier}倍)`, undefined, postId);
      
      db.run(`UPDATE bets SET status = 'won', payout = ?, settled_at = CURRENT_TIMESTAMP WHERE id = ?`, [payout, betId]);
      won++;
      await createNotification(userId, userId, 'bet_result', postId, undefined,
        { allowSelf: true, data: { bet_id: betId, status: 'won', payout, amount, target_likes: targetLikes } });
    } else {
      db.run(`UPDATE bets SET status = 'lost', settled_at = CURRENT_TIMESTAMP WHERE id = ?`, [betId]);
      lost++;
      await createNotification(userId, userId, 'bet_result', postId, undefined,
        { allowSelf: true, data: { bet_id: betId, status: 'lost', payout: 0, amount, target_likes: targetLikes, likes_count: likesCount } });
    }
      settled++;
    } catch (error) {
      // addCoins が成功した後に won 更新で失敗した場合、active に戻すと次回二重支払いになる。
      // 支払い取引の有無で分岐し、支払い済みなら won に確定させる。
      const payoutTx = db.exec(
        `SELECT id FROM transactions WHERE user_id = ? AND type = ? AND related_post_id = ? AND description LIKE ? LIMIT 1`,
        [userId, TRANSACTION_TYPES.BET_WON, postId, `%bet#${betId} %`]
      );
      try {
        if (payoutTx.length > 0 && payoutTx[0].values.length > 0) {
          db.run(`UPDATE bets SET status = 'won', payout = ?, settled_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'settling'`, [payout, betId]);
        } else {
          db.run(`UPDATE bets SET status = 'active' WHERE id = ? AND status = 'settling'`, [betId]);
        }
        await saveDb();
      } catch { /* 次回起動時の settling 回収に委ねる */ }
      throw error;
    }
  }
  
  await saveDb();
  return { settled, won, lost };
  } finally {
    release();
  }
}

// ユーザーのベット履歴を取得
export async function getUserBets(userId: number, status?: string, limit?: number, offset = 0): Promise<BetWithDetails[]> {
  const db = await getDb();
  
  let query = `
    SELECT b.*, p.content as post_content, p.likes_count as post_likes, u.username
    FROM bets b
    LEFT JOIN posts p ON b.post_id = p.id
    LEFT JOIN users u ON p.user_id = u.id
    WHERE b.user_id = ?
  `;
  const params: (number | string)[] = [userId];
  
  if (status) {
    query += ` AND b.status = ?`;
    params.push(status);
  }
  
  query += ` ORDER BY b.created_at DESC, b.id DESC`;
  if (limit !== undefined) {
    query += ` LIMIT ? OFFSET ?`;
    params.push(limit, offset);
  }
  
  const result = db.exec(query, params);
  if (result.length === 0) return [];
  
  return result[0].values.map(row => {
    const obj: Record<string, unknown> = {};
    result[0].columns.forEach((col, i) => obj[col] = row[i]);
    return obj as unknown as BetWithDetails;
  });
}

// 投稿のベット情報を取得
export async function getPostBets(postId: number): Promise<{ totalBets: number; totalAmount: number }> {
  const db = await getDb();
  const result = db.exec(
    `SELECT COUNT(*) as count, COALESCE(SUM(amount), 0) as total FROM bets WHERE post_id = ? AND status = 'active'`,
    [postId]
  );
  
  if (result.length === 0 || result[0].values.length === 0) {
    return { totalBets: 0, totalAmount: 0 };
  }
  
  return {
    totalBets: result[0].values[0][0] as number,
    totalAmount: result[0].values[0][1] as number,
  };
}
