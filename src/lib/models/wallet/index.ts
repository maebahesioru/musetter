/**
 * ウォレットモジュール - メインエクスポート
 */

// 型定義
export type { Wallet, Transaction, Bet, WalletRanking, BetWithDetails } from './types';

// 基本操作
export {
  getOrCreateWallet,
  getBalance,
  addCoins,
  spendCoins,
  refundSpentCoins,
  reverseEarnedCoins,
  getTransactions,
  getWalletRanking,
  hasReceivedReward,
  getTodayRewardCount,
} from './core';

// 送金・チップ
export { transferCoins, sendTip } from './transfer';

// ボーナス
export { claimDailyBonus, hasDailyBonusClaimed } from './bonus';

// ベット
export { placeBet, settleBets, getUserBets, getPostBets } from './betting';
