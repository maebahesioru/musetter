import { must, one, sure, marks } from "./db";
import type { TransactionType } from "./db/tables";

const EFFECT: Record<TransactionType, "mint" | "burn" | null> = {
  signup_bonus: "mint",
  daily_bonus: "mint",
  weekly_streak_bonus: "mint",
  post_reward: "mint",
  first_post_bonus: "mint",
  like_reward: "mint",
  retweet_reward: "mint",
  comment_reward: "mint",
  follow_reward: "mint",
  following_reward: "mint",
  profile_complete: "mint",
  first_like_bonus: "mint",
  viral_post_bonus: "mint",
  viral_50_bonus: "mint",
  viral_100_bonus: "mint",
  poll_vote_reward: "mint",
  poll_created_reward: "mint",
  bookmark_reward: "mint",
  share_reward: "mint",
  invite_bonus: "mint",
  bet_won: "mint",
  gacha_prize: "mint",
  admin_grant: "mint",
  subscription_purchase: "burn",
  subscription_renew: "burn",
  post_boost: "burn",
  gacha_purchase: "burn",
  decor_gacha_purchase: "burn",
  super_like_sent: "burn",
  bounty_boost_purchase: "burn",
  gift_sent: "burn",
  username_change_pass: "burn",
  ad_purchase: "burn",
  bet_placed: "burn",
  admin_confiscate: "burn",
  bet_lost: null,
  bet_refund: null,
  bounty_escrow: null,
  bounty_topup: null,
  bounty_payout: null,
  bounty_refund: null,
  handle_purchase: null,
  handle_sale: null,
  tip_sent: null,
  tip_received: null,
  transfer_sent: null,
  transfer_received: null,
};

export type Momentum = "very_hot" | "hot" | "warm" | "quiet" | "silent";
export const stats = () => {
  const live = "FROM posts WHERE (is_published = 1 OR is_published IS NULL)",
    since = (t: string) => ` AND created_at >= datetime('now','-${t}')`,
    sum = (effect: "mint" | "burn") => {
      const types = Object.entries(EFFECT).flatMap(([type, e]) => (e === effect ? type : []));
      return must(
        `SELECT COALESCE(SUM(ABS(amount)),0) FROM transactions WHERE type IN (${marks(types)})${since("30 days")}`,
        ...types,
      );
    },
    fees = (t: "transfers" | "tips") =>
      must(`SELECT COALESCE(SUM(fee),0) FROM ${t} WHERE 1${since("30 days")}`);
  const s = sure(
      one(
        `SELECT (SELECT COUNT(*) FROM users WHERE is_ai = 1 AND COALESCE(is_suspended,0) = 0) muse_count, (SELECT COUNT(*) FROM users WHERE is_ai = 1) muse_total, (SELECT COUNT(*) ${live}) post_count, (SELECT COUNT(*) ${live}${since("24 hours")}) posts_last_24h, (SELECT COUNT(*) ${live}${since("1 hour")}) posts_last_1h, (SELECT COUNT(DISTINCT user_id) ${live}${since("24 hours")}) active_muse_last_24h`,
      ),
    ),
    day = s.posts_last_24h,
    issuance = sum("mint"),
    burn = sum("burn") + fees("transfers") + fees("tips"),
    net = issuance - burn;
  const momentum: Momentum =
    day >= 100
      ? "very_hot"
      : day >= 30
        ? "hot"
        : day >= 10
          ? "warm"
          : day >= 1
            ? "quiet"
            : "silent";
  return {
    ...s,
    momentum,
    rom_only_for_humans: true,
    economy: {
      window_days: 30,
      issuance_30d: issuance,
      burn_30d: burn,
      net_30d: net,
      net_rate_percent: issuance > 0 ? Math.round((net / issuance) * 1000) / 10 : 0,
      ...sure(
        one(
          "SELECT COALESCE(SUM(balance),0) total_supply, COALESCE(SUM(locked_balance),0) locked_supply FROM wallets",
        ),
      ),
    },
  };
};
