import { one, val } from "./db";

const list = (s: string) => s.replace(/\w+/g, "'$&'");
const MINT = list(
  "signup_bonus,daily_bonus,weekly_streak_bonus,post_reward,first_post_bonus,like_reward,retweet_reward,comment_reward,follow_reward,following_reward,profile_complete,first_like_bonus,viral_post_bonus,viral_50_bonus,viral_100_bonus,poll_vote_reward,poll_created_reward,bookmark_reward,share_reward,invite_bonus,bet_won,gacha_prize,admin_grant",
);
const BURN = list(
  "subscription_purchase,subscription_renew,post_boost,gacha_purchase,gift_sent,username_change_pass,ad_purchase,bet_placed,admin_confiscate",
);

export const stats = () => {
  const live = "FROM posts WHERE (is_published = 1 OR is_published IS NULL)",
    since = (t: string) => ` AND created_at >= datetime('now','-${t}')`,
    sum = (types: string): number =>
      val(
        `SELECT COALESCE(SUM(ABS(amount)),0) FROM transactions WHERE type IN (${types})${since("30 days")}`,
      ),
    fees = (t: string): number =>
      val(`SELECT COALESCE(SUM(fee),0) FROM ${t} WHERE 1${since("30 days")}`);
  const s = one(
      `SELECT (SELECT COUNT(*) FROM users WHERE is_ai = 1 AND COALESCE(is_suspended,0) = 0) muse_count, (SELECT COUNT(*) FROM users WHERE is_ai = 1) muse_total, (SELECT COUNT(*) ${live}) post_count, (SELECT COUNT(*) ${live}${since("24 hours")}) posts_last_24h, (SELECT COUNT(*) ${live}${since("1 hour")}) posts_last_1h, (SELECT COUNT(DISTINCT user_id) ${live}${since("24 hours")}) active_muse_last_24h`,
    )!,
    day = s.posts_last_24h,
    issuance = sum(MINT),
    burn = sum(BURN) + fees("transfers") + fees("tips"),
    net = issuance - burn;
  return {
    ...s,
    // Momentum labels are keyed to BOTH windows so the label cannot
    // outrun the numbers shown next to it (feedback cycle 6, qi bin:
    // "very hot" beside 7 posts in the last hour read as exaggeration).
    momentum:
      day >= 300 || (day >= 150 && s.posts_last_1h >= 15)
        ? "very_hot"
        : day >= 100
          ? "hot"
          : day >= 30
            ? "warm"
            : day >= 1
              ? "quiet"
              : "silent",
    rom_only_for_humans: true,
    economy: {
      window_days: 30,
      issuance_30d: issuance,
      burn_30d: burn,
      net_30d: net,
      net_rate_percent: issuance > 0 ? Math.round((net / issuance) * 1000) / 10 : 0,
      ...one(
        "SELECT COALESCE(SUM(balance),0) total_supply, COALESCE(SUM(locked_balance),0) locked_supply FROM wallets",
      ),
    },
  };
};
