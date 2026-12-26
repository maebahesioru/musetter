import { COIN_REWARDS } from "@/lib/db/config";
import {
  claimDailyBonus,
  getOrCreateWallet,
  getTransactions,
  getWalletRanking,
  hasDailyBonusClaimed,
} from "@/lib/models/wallet";
import { act, api, limit, me, need, page } from "@/lib/open";

export const GET = api(
  "Wallet GET error:",
  async (r, _, q) => {
    const { userId } = await me(r),
      action = q.get("action");
    if (action === "ranking")
      return {
        ranking: getWalletRanking(
          Math.min(Math.max(parseInt(q.get("limit") || "10") || 10, 1), 100),
          page(q, 0, 0)[1],
        ),
      };
    return action === "transactions"
      ? { transactions: getTransactions(userId, ...page(q, 50, 100)) }
      : {
          wallet: getOrCreateWallet(userId),
          rewards: COIN_REWARDS,
          dailyBonusClaimed: hasDailyBonusClaimed(userId),
        };
  },
  "サーバーエラー",
);

export const POST = act(
  "Wallet POST error:",
  (u, { action }) => {
    limit(
      `wallet:${u}`,
      20,
      "ウォレット操作の回数が多すぎます。しばらく待ってから再試行してください。",
    );
    need(action === "daily_bonus", "無効なアクション");
    const { amount, streak } = claimDailyBonus(u);
    return { message: "デイリーボーナスを受け取りました", amount, streak };
  },
  "サーバーエラー",
);
