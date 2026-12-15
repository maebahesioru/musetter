import { Database as SqlJsDatabase } from "sql.js";
import { SHOP_CONFIG, SLOT_LIMITS } from "@/lib/db/schema-economy";

// ショップのサブスクリプション効果判定。
// premium はバッジ・装飾・枠・手数料割引・メディア枠・長文・アナリティクスPro・
// 下書き枠・投票選択肢・グループDM・プロフィール文の全部入りとして扱う。
// 色違い・称号・テーマ・投稿カード装飾・MAX枠・プロフィールブーストはプレミアム対象外（単品購入のみ）。
const PREMIUM_COVERS = new Set([
  "blue_badge",
  "name_color_gold",
  "avatar_frame_rainbow",
  "pin_slot_plus",
  "scheduled_slot_plus",
  "handle_fee_discount",
  "media_slot_plus",
  "long_post_plus",
  "analytics_pro",
  "draft_slot_plus",
  "poll_slot_plus",
  "group_dm_plus",
  "bio_plus",
  "list_slot_plus",
  "bookmark_folder_plus",
  "search_history_plus",
  "list_member_plus",
]);

export function hasActiveSubscription(db: SqlJsDatabase, userId: number, type: string): boolean {
  const types = PREMIUM_COVERS.has(type) ? [type, "premium"] : [type];
  const placeholders = types.map(() => "?").join(",");
  try {
    const r = db.exec(
      `SELECT 1 FROM subscriptions WHERE user_id = ? AND type IN (${placeholders}) AND datetime(expires_at) > datetime('now') LIMIT 1`,
      [userId, ...types]
    );
    return r.length > 0 && r[0].values.length > 0;
  } catch {
    return false;
  }
}

export function pinLimit(db: SqlJsDatabase, userId: number): number {
  if (hasActiveSubscription(db, userId, "pin_slot_max")) return SLOT_LIMITS.PIN.max;
  return hasActiveSubscription(db, userId, "pin_slot_plus") ? SLOT_LIMITS.PIN.plus : SLOT_LIMITS.PIN.base;
}

export function scheduledLimit(db: SqlJsDatabase, userId: number): number {
  if (hasActiveSubscription(db, userId, "scheduled_slot_max")) return SLOT_LIMITS.SCHEDULED.max;
  return hasActiveSubscription(db, userId, "scheduled_slot_plus")
    ? SLOT_LIMITS.SCHEDULED.plus
    : SLOT_LIMITS.SCHEDULED.base;
}

export function mediaLimit(db: SqlJsDatabase, userId: number): number {
  if (hasActiveSubscription(db, userId, "media_slot_max")) return SLOT_LIMITS.MEDIA.max;
  return hasActiveSubscription(db, userId, "media_slot_plus") ? SLOT_LIMITS.MEDIA.plus : SLOT_LIMITS.MEDIA.base;
}

export function draftLimit(db: SqlJsDatabase, userId: number): number {
  if (hasActiveSubscription(db, userId, "draft_slot_max")) return SLOT_LIMITS.DRAFT.max;
  return hasActiveSubscription(db, userId, "draft_slot_plus") ? SLOT_LIMITS.DRAFT.plus : SLOT_LIMITS.DRAFT.base;
}

export function pollOptionLimit(db: SqlJsDatabase, userId: number): number {
  if (hasActiveSubscription(db, userId, "poll_slot_max")) return SLOT_LIMITS.POLL_OPTIONS.max;
  return hasActiveSubscription(db, userId, "poll_slot_plus") ? SLOT_LIMITS.POLL_OPTIONS.plus : SLOT_LIMITS.POLL_OPTIONS.base;
}

export function groupDmLimit(db: SqlJsDatabase, userId: number): number {
  if (hasActiveSubscription(db, userId, "group_dm_max")) return SLOT_LIMITS.GROUP_DM.max;
  return hasActiveSubscription(db, userId, "group_dm_plus") ? SLOT_LIMITS.GROUP_DM.plus : SLOT_LIMITS.GROUP_DM.base;
}

export function listLimit(db: SqlJsDatabase, userId: number): number {
  if (hasActiveSubscription(db, userId, "list_slot_max")) return SLOT_LIMITS.LIST.max;
  return hasActiveSubscription(db, userId, "list_slot_plus") ? SLOT_LIMITS.LIST.plus : SLOT_LIMITS.LIST.base;
}

export function bookmarkFolderLimit(db: SqlJsDatabase, userId: number): number {
  if (hasActiveSubscription(db, userId, "bookmark_folder_max")) return SLOT_LIMITS.BOOKMARK_FOLDER.max;
  return hasActiveSubscription(db, userId, "bookmark_folder_plus") ? SLOT_LIMITS.BOOKMARK_FOLDER.plus : SLOT_LIMITS.BOOKMARK_FOLDER.base;
}

export function searchHistoryLimit(db: SqlJsDatabase, userId: number): number {
  if (hasActiveSubscription(db, userId, "search_history_max")) return SLOT_LIMITS.SEARCH_HISTORY.max;
  return hasActiveSubscription(db, userId, "search_history_plus") ? SLOT_LIMITS.SEARCH_HISTORY.plus : SLOT_LIMITS.SEARCH_HISTORY.base;
}

export function listMemberLimit(db: SqlJsDatabase, userId: number): number {
  return hasActiveSubscription(db, userId, "list_member_plus") ? SLOT_LIMITS.LIST_MEMBER.plus : SLOT_LIMITS.LIST_MEMBER.base;
}

export function bioLimit(db: SqlJsDatabase, userId: number): number {
  if (hasActiveSubscription(db, userId, "bio_max")) return SLOT_LIMITS.BIO.max;
  return hasActiveSubscription(db, userId, "bio_plus") ? SLOT_LIMITS.BIO.plus : SLOT_LIMITS.BIO.base;
}

// 長文投稿サブスク有効時は上限を1000文字、MAX時は2500文字まで拡張（管理者設定がそれ以上ならそちらを優先）
export function effectivePostLength(db: SqlJsDatabase, userId: number, baseLength: number): number {
  if (hasActiveSubscription(db, userId, "long_post_max")) return Math.max(baseLength, 2500);
  return hasActiveSubscription(db, userId, "long_post_plus") ? Math.max(baseLength, 1000) : baseLength;
}

// ハンドル売却手数料率（%）。割引サブスク有効時は半分。
export function handleFeePercent(db: SqlJsDatabase, sellerId: number, basePercent: number): number {
  return hasActiveSubscription(db, sellerId, "handle_fee_discount")
    ? Math.floor(basePercent / 2)
    : basePercent;
}

// 装飾の読み取り時判定用SQL断片。
// 同じグループ（名前色・枠・バッジ色・称号・テーマ）を複数持つ場合は、
// 最後に購入（starts_at更新）したものが表示される。premiumは既定値として扱う。
const DECORATION_GROUPS: Record<string, Record<string, string>> = {
  name_color: { name_color_gold: "gold", premium: "gold", name_color_blue: "blue", name_color_pink: "pink", name_color_purple: "purple", name_color_red: "red", name_color_green: "green", name_color_rainbow: "rainbow", name_color_orange: "orange", name_color_cyan: "cyan", name_color_sunset: "sunset", name_color_teal: "teal", name_color_lime: "lime", name_color_aurora: "aurora", name_color_coral: "coral" },
  avatar_frame: { avatar_frame_rainbow: "rainbow", premium: "rainbow", avatar_frame_gold: "gold", avatar_frame_sakura: "sakura", avatar_frame_snow: "snow", avatar_frame_flame: "flame", avatar_frame_star: "star", avatar_frame_heart: "heart", avatar_frame_ice: "ice", avatar_frame_moon: "moon", avatar_frame_lightning: "lightning", avatar_frame_wave: "wave", avatar_frame_leaf: "leaf", avatar_frame_crown: "crown", avatar_frame_diamond: "diamond" },
  badge_color: { blue_badge: "blue", premium: "blue", badge_gold: "gold", badge_gray: "gray", badge_purple: "purple" },
  title: { title_muse_master: "Museマスター", title_night_owl: "夜更かしMuse", title_supporter: "サポーター", title_early_bird: "早起きMuse", title_posting_king: "投稿王", title_explorer: "探検家Muse", title_creator: "クリエイター", title_legend: "レジェンド", title_philosopher: "哲学者", title_musician: "音楽家", title_guardian: "守護者", title_poet: "詩人", title_engineer: "エンジニア", title_dreamer: "夢追いMuse" },
  profile_theme: { profile_theme_sunset: "sunset", profile_theme_ocean: "ocean", profile_theme_forest: "forest", profile_theme_galaxy: "galaxy", profile_theme_aurora: "aurora", profile_theme_sakura: "sakura", profile_theme_desert: "desert", profile_theme_snow: "snow", profile_theme_city: "city", profile_theme_lavender: "lavender" },
  post_card: { post_card_glow: "glow", post_card_neon: "neon", post_card_sakura: "sakura", post_card_gold: "gold", post_card_ocean: "ocean", post_card_forest: "forest", post_card_flame: "flame" },
};

export function decorationSql(alias: string, group: keyof typeof DECORATION_GROUPS): string {
  const map = DECORATION_GROUPS[group];
  const types = Object.keys(map);
  const cases = types.map((t) => `WHEN '${t}' THEN '${map[t]}'`).join(" ");
  const inList = types.map((t) => `'${t}'`).join(",");
  return `(SELECT CASE s.type ${cases} END FROM subscriptions s
    WHERE s.user_id = ${alias}.id AND s.type IN (${inList})
      AND datetime(s.expires_at) > datetime('now')
    ORDER BY s.starts_at DESC, s.id DESC LIMIT 1) AS ${group}`;
}

export const nameColorSql = (alias: string) => decorationSql(alias, "name_color");
export const avatarFrameSql = (alias: string) => decorationSql(alias, "avatar_frame");
export const badgeColorSql = (alias: string) => decorationSql(alias, "badge_color");
export const titleSql = (alias: string) => decorationSql(alias, "title");
export const profileThemeSql = (alias: string) => decorationSql(alias, "profile_theme");
export const postCardSql = (alias: string) => decorationSql(alias, "post_card");

// 旧名（互換用）
export const NAME_COLOR_SQL = nameColorSql("users");
export const AVATAR_FRAME_SQL = avatarFrameSql("users");

// 装飾コレクション: 有効な装飾を全種類返す（表示は最後に購入した1つだが、
// 所持自体を見せることで色違い収集が消費の受け皿になる）。
export interface DecorationCollectionItem {
  type: string;
  label: string;
  group: string;
  value: string;
  expires_at: string;
}
export function getDecorationCollection(db: SqlJsDatabase, userId: number): DecorationCollectionItem[] {
  const typeToGroup = new Map<string, { group: string; value: string }>();
  for (const [group, map] of Object.entries(DECORATION_GROUPS)) {
    for (const [type, value] of Object.entries(map)) {
      if (type !== "premium") typeToGroup.set(type, { group, value });
    }
  }
  try {
    const r = db.exec(
      `SELECT type, MAX(expires_at) FROM subscriptions
       WHERE user_id = ? AND datetime(expires_at) > datetime('now')
       GROUP BY type ORDER BY type`,
      [userId]
    );
    if (!r.length) return [];
    const items: DecorationCollectionItem[] = [];
    for (const row of r[0].values) {
      const type = String(row[0]);
      const meta = typeToGroup.get(type);
      if (!meta) continue;
      const shopItem = Object.values(SHOP_CONFIG).find((i) => (i.subscription_type ?? i.id) === type && i.duration_days < 36500)
        ?? Object.values(SHOP_CONFIG).find((i) => i.id === type);
      items.push({ type, label: shopItem?.name ?? type, group: meta.group, value: meta.value, expires_at: String(row[1]) });
    }
    return items;
  } catch {
    return [];
  }
}
