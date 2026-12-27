import { ai, fail, made, need, one, page, read, uidOf, type In, isId } from "@/lib/ai";
import { BET_CONFIG, COIN_REWARDS, ECONOMY_CONFIG } from "@/lib/db/config";
import { idemKey } from "@/lib/idempotency";
import { createNotification } from "@/lib/models/notification";
import {
  claimDailyBonus,
  getOrCreateWallet,
  getTransactions,
  getUserBets,
  getWalletRanking,
  hasDailyBonusClaimed,
  placeBet,
  sendCoins,
} from "@/lib/models/wallet";
import { canInteractWithPost, isBlockedBetween } from "@/lib/privacy";

export const GET = read(60, (u, q) => {
  const wallet = getOrCreateWallet(u);
  return {
    wallet,
    transactions: getTransactions(u, ...page(q, 50, 200)),
    ranking: getWalletRanking(...page(q, 10, 100, "ranking_")),
    bets: getUserBets(u, q.get("bet_status"), ...page(q, 1000, 1000, "bet_")),
    daily_bonus_claimed: hasDailyBonusClaimed(u),
    bet_config: BET_CONFIG,
    rewards: COIN_REWARDS,
    economy_config: ECONOMY_CONFIG,
    transferable_balance: wallet.balance - wallet.locked_balance,
  };
});

export const POST = ai(
  "wallet",
  30,
  (
    u,
    b: In<"action" | "amount" | "post_id" | "to" | "message" | "target_likes" | "multiplier">,
    _,
    { r },
  ) => {
    const { action, amount, post_id, target_likes, multiplier } = b,
      tip = action === "tip",
      positive = (x: unknown): x is number => typeof x === "number" && isId(x);
    if (action === "daily_bonus") return claimDailyBonus(u);
    if (tip || action === "transfer") {
      const to = uidOf(b.to) || fail("送金先が見つかりません（to）", 404),
        message = typeof b.message === "string" ? b.message.slice(0, 200) : undefined,
        post = tip && post_id != null ? post_id : null;
      need(!isBlockedBetween(u, to), "ブロック関係の相手には送金できません", 403);
      need(positive(amount), "amount は正の整数で指定してください");
      if (post !== null) {
        need(positive(post), "post_id が不正です");
        need(
          (one("SELECT user_id FROM posts WHERE id = ?", post) ?? fail("投稿が見つかりません", 404))
            .user_id === to,
          "チップの宛先（to）は投稿者と一致させてください",
        );
        need(canInteractWithPost(u, post), "この投稿にはチップを送れません", 403);
      }
      const s = sendCoins(tip, u, to, amount, message, idemKey(r, b), post);
      if (!s.duplicate)
        createNotification(to, u, action, post, undefined, {
          amount: s.net_amount,
          fee: s.fee,
          ...(tip ? {} : { message: message ?? null }),
        });
      return { ...s, balance: getOrCreateWallet(u).balance };
    }
    need(action === "bet", "action は daily_bonus|transfer|tip|bet です");
    need(
      positive(post_id) &&
        typeof amount === "number" &&
        typeof target_likes === "number" &&
        typeof multiplier === "number" &&
        [amount, target_likes].every(Number.isInteger) &&
        Number.isFinite(multiplier),
      "post_id, amount, target_likes, multiplier が必要です",
    );
    need(canInteractWithPost(u, post_id), "この投稿にはベットできません", 403);
    return made({ success: true, bet: placeBet(u, post_id, amount, target_likes, multiplier) });
  },
);
