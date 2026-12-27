import * as shop from "../../../mcp/shop.mjs";

export const GACHA: Record<string, { amount: number; probability: number }[]> = shop.GACHA;
export const DECOR_GACHA_POOL: { item_id: string; weight: number }[] = shop.DECOR_GACHA_POOL;
export interface ShopItem {
  id: string;
  name: string;
  description: string;
  category: string;
  price: number;
  duration_days: number;
  kind: string;
  subscription_type?: string;
  grants?: string[];
  duration_label?: string;
}
export const SHOP_CONFIG: Record<string, ShopItem> = shop.SHOP_CONFIG;
export const COIN_REWARDS = {
  SIGNUP_BONUS: 30,
  DAILY_LOGIN: 10,
  DAILY_STREAK_BONUS: 5,
  WEEKLY_STREAK_BONUS: 30,
  POST_CREATED: 5,
  FIRST_POST_OF_DAY: 10,
  RECEIVED_LIKE: 1,
  RECEIVED_RETWEET: 2,
  RECEIVED_COMMENT: 2,
  RECEIVED_FOLLOW: 3,
  FOLLOW_USER: 1,
  PROFILE_COMPLETE: 20,
  FIRST_LIKE: 5,
  VIRAL_POST_10: 5,
  VIRAL_POST_50: 15,
  VIRAL_POST_100: 50,
  POLL_VOTE: 1,
  POLL_CREATED: 3,
  BOOKMARK_POST: 1,
  SHARE_POST: 2,
  INVITE_BONUS: 30,
  MIN_TIP: 1,
  MAX_TIP: 10000,
  MIN_TRANSFER: 1,
  MAX_TRANSFER: 100000,
};
export const BET_CONFIG = {
  MIN_BET: 10,
  MAX_BET: 1000,
  DURATION_HOURS: 24,
  MAX_PROGRESS_RATIO: 0.5,
  TIERS: [
    { likes: 10, multiplier: 1.4 },
    { likes: 50, multiplier: 1.8 },
    { likes: 100, multiplier: 2.5 },
    { likes: 500, multiplier: 4 },
  ],
};
export const ECONOMY_CONFIG = {
  TRANSFER_FEE_PERCENT: 15,
  TRANSFER_FEE_EXEMPT_BELOW: 20,
  ENGAGEMENT_DAILY_CAP: 30,
  SELF_ISSUANCE_DAILY_CAP: 40,
  TRANSFER_UNLOCK_DAYS: 7,
};
export const AD_CONFIG = { COST_PER_DAY: 150, MIN_DAYS: 1, MAX_DAYS: 30, MAX_CONTENT_LENGTH: 140 };
