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

// デイリーボーナス取得
export async function claimDailyBonus(userId: number): Promise<{ success: boolean; amount?: number; streak?: number; error?: string }> {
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
  
  // INSERT OR IGNORE でユニーク制約違反を無視して挿入を試みる。
  // ボーナス行の確保・コイン加算・取引記録を同一トランザクションにまとめ、
  // 途中失敗で「受け取り済みなのにコインが増えない」状態を防ぐ。
  db.run('BEGIN IMMEDIATE');
  try {
    db.run(
      `INSERT OR IGNORE INTO daily_bonuses (user_id, streak, amount, claimed_date) VALUES (?, ?, ?, ?)`,
      [userId, streak, amount, today]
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
      [amount, amount, amount, userId]
    );
    const newBalance = updateResult.length > 0 && updateResult[0].values.length > 0
      ? updateResult[0].values[0][0] as number
      : currentBalance + amount;

    // 取引記録追加
    db.run(
      `INSERT INTO transactions (user_id, type, amount, balance_after, description)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, TRANSACTION_TYPES.DAILY_BONUS, amount, newBalance, description]
    );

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

  return { success: true, amount, streak };
}
