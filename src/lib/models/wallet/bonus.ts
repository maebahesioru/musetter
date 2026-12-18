/**
 * ボーナス機能
 */

import { getDb, saveDb } from '../../db';
import { COIN_REWARDS, TRANSACTION_TYPES } from '../../db/schema-economy';

// JSTの日付を YYYY-MM-DD で返す。UTC ミリ秒に +9h して UTC getter で読むため、
// プロセスの TZ（UTC / Asia/Tokyo 等）に依存しない。
function formatJstDate(base: Date): string {
  const jst = new Date(base.getTime() + 9 * 60 * 60 * 1000);
  const year = jst.getUTCFullYear();
  const month = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const day = String(jst.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// JSTで今日の日付を取得（YYYY-MM-DD形式）
function getJSTToday(): string {
  return formatJstDate(new Date());
}

// JSTで昨日の日付を取得（YYYY-MM-DD形式）
function getJSTYesterday(): string {
  return formatJstDate(new Date(Date.now() - 24 * 60 * 60 * 1000));
}

// 今日のボーナスが受け取り済みかチェック
export async function hasDailyBonusClaimed(userId: number): Promise<boolean> {
  const db = await getDb();
  const today = getJSTToday();
  
  // claimed_dateカラムで直接チェック（ユニーク制約と一致）
  const result = db.exec(
    `SELECT id FROM daily_bonuses WHERE user_id = ? AND claimed_date = ?`,
    [userId, today]
  );
  
  return result.length > 0 && result[0].values.length > 0;
}

// デイリーボーナス取得。
// 7日連続に到達した日（streak が7の倍数）は、デイリー分に加えて
// 週間連続ボーナス WEEKLY_STREAK_BONUS（30 MSC）を別取引で付与する。
// デイリー本体は 10 + min((streak-1)*5, 20) で、7日目は 10+20=30 MSC。
// よって7日目の合計は 30（デイリー）+ 30（週間）= 60 MSC。
// 二重付与防止は daily_bonuses の UNIQUE(user_id, claimed_date) が担う
// （同じ日の再請求は行を確保できず、週間分も付与されない）。
export async function claimDailyBonus(userId: number): Promise<{ success: boolean; amount?: number; daily_amount?: number; weekly_bonus?: number; streak?: number; error?: string }> {
  const db = await getDb();
  const today = getJSTToday();
  
  // 連続ログイン日数を先に計算
  const yesterdayStr = getJSTYesterday();
  const yesterdayBonus = db.exec(
    `SELECT streak FROM daily_bonuses WHERE user_id = ? AND claimed_date = ?`,
    [userId, yesterdayStr]
  );
  
  let streak = 1;
  if (yesterdayBonus.length > 0 && yesterdayBonus[0].values.length > 0) {
    streak = (yesterdayBonus[0].values[0][0] as number) + 1;
  }
  
  // ストリーク加算は+20で頭打ち（最大30 MSC/日）。無制限だと長期継続で発行量が際限なく増えるため
  const amount = COIN_REWARDS.DAILY_LOGIN + Math.min((streak - 1) * COIN_REWARDS.DAILY_STREAK_BONUS, 20);
  const weeklyBonus = streak % 7 === 0 ? COIN_REWARDS.WEEKLY_STREAK_BONUS : 0;
  const totalAmount = amount + weeklyBonus;
  
  // INSERT OR IGNORE でユニーク制約違反を無視して挿入を試みる。
  // ボーナス行の確保・コイン加算・取引記録を同一トランザクションにまとめ、
  // 途中失敗で「受け取り済みなのにコインが増えない」状態を防ぐ。
  db.run('BEGIN IMMEDIATE');
  try {
    db.run(
      `INSERT OR IGNORE INTO daily_bonuses (user_id, streak, amount, claimed_date) VALUES (?, ?, ?, ?)`,
      [userId, streak, totalAmount, today]
    );

    // 挿入された行数をチェック（changes()で確認）
    const changesResult = db.exec(`SELECT changes()`);
    const rowsInserted = changesResult.length > 0 && changesResult[0].values.length > 0
      ? changesResult[0].values[0][0] as number
      : 0;

    // 挿入されなかった = 既に今日のボーナスを受け取り済み
    if (rowsInserted === 0) {
      db.run('ROLLBACK');
      return { success: false, error: '本日のボーナスは既に受け取り済みです' };
    }

    // 挿入成功 - コイン付与処理
    const description = streak > 1 ? `デイリーボーナス (${streak}日連続)` : 'デイリーボーナス (1日目)';

    // ウォレット取得
    const walletResult = db.exec(`SELECT * FROM wallets WHERE user_id = ?`, [userId]);
    let currentBalance = 0;

    if (walletResult.length > 0 && walletResult[0].values.length > 0) {
      const cols = walletResult[0].columns;
      const balanceIdx = cols.indexOf('balance');
      currentBalance = walletResult[0].values[0][balanceIdx] as number;
    } else {
      // ウォレットがない場合は作成
      db.run(
        `INSERT INTO wallets (user_id, balance, locked_balance, total_earned) VALUES (?, ?, ?, ?)`,
        [userId, COIN_REWARDS.SIGNUP_BONUS, COIN_REWARDS.SIGNUP_BONUS, COIN_REWARDS.SIGNUP_BONUS]
      );
      // ウォレット新規作成時は登録ボーナスも台帳に記録する（残高と取引履歴の不一致を防ぐ）
      db.run(
        `INSERT INTO transactions (user_id, type, amount, balance_after, description) VALUES (?, ?, ?, ?, ?)`,
        [userId, TRANSACTION_TYPES.SIGNUP_BONUS, COIN_REWARDS.SIGNUP_BONUS, COIN_REWARDS.SIGNUP_BONUS, '新規登録ボーナス']
      );
      currentBalance = COIN_REWARDS.SIGNUP_BONUS;
    }

    // 絶対値で上書きすると同時更新を取りこぼすため差分更新にし、実残高を RETURNING で受け取る
    // デイリーは送金不可残高として付与する（複垢ファーミング封じ。ショップ・広告では使用可）
    const updateResult = db.exec(
      `UPDATE wallets SET balance = balance + ?, locked_balance = COALESCE(locked_balance,0) + ?, total_earned = total_earned + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? RETURNING balance`,
      [totalAmount, totalAmount, totalAmount, userId]
    );
    const newBalance = updateResult.length > 0 && updateResult[0].values.length > 0
      ? updateResult[0].values[0][0] as number
      : currentBalance + totalAmount;

    // 取引記録追加（週間分は別取引。balance_after はデイリー分→週間分の順に積む）
    db.run(
      `INSERT INTO transactions (user_id, type, amount, balance_after, description)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, TRANSACTION_TYPES.DAILY_BONUS, amount, newBalance - weeklyBonus, description]
    );
    if (weeklyBonus > 0) {
      db.run(
        `INSERT INTO transactions (user_id, type, amount, balance_after, description)
         VALUES (?, ?, ?, ?, ?)`,
        [userId, TRANSACTION_TYPES.WEEKLY_STREAK_BONUS, weeklyBonus, newBalance, `週間連続ボーナス (${streak}日連続)`]
      );
    }

    db.run('COMMIT');
  } catch (error) {
    try {
      db.run('ROLLBACK');
    } catch {
      // ロールバック失敗時は元のエラーを優先する
    }
    throw error;
  }

  await saveDb();

  return { success: true, amount: totalAmount, daily_amount: amount, weekly_bonus: weeklyBonus, streak };
}
