import { marks, one, rows, run, val } from "../db";
import { SHOP_CONFIG, type ShopItem } from "../db/config";

const PREMIUM_COVERS =
  /^(blue_badge|name_color_gold|avatar_frame_rainbow|handle_fee_discount|analytics_pro|(pin_slot|scheduled_slot|media_slot|long_post|draft_slot|poll_slot|group_dm|bio|list_slot|bookmark_folder|search_history|list_member)_plus)$/;
export const hasActiveSubscription = (userId: number, type: string): boolean => {
  const types = PREMIUM_COVERS.test(type) ? [type, "premium"] : [type];
  try {
    return !!val(
      `SELECT 1 FROM subscriptions WHERE user_id = ? AND type IN (${marks(types)}) AND datetime(expires_at) > datetime('now') LIMIT 1`,
      userId,
      ...types,
    );
  } catch {
    return false;
  }
};
const slot = (name: string, base: number, plus: number, max: number) => (userId: number) =>
  hasActiveSubscription(userId, name + "_max")
    ? max
    : hasActiveSubscription(userId, name + "_plus")
      ? plus
      : base;
export const pinLimit = slot("pin_slot", 1, 3, 5);
export const scheduledLimit = slot("scheduled_slot", 10, 50, 100);
export const mediaLimit = slot("media_slot", 4, 8, 12);
export const draftLimit = slot("draft_slot", 100, 300, 1000);
export const pollOptionLimit = slot("poll_slot", 4, 8, 12);
export const groupDmLimit = slot("group_dm", 50, 100, 200);
export const listLimit = slot("list_slot", 100, 300, 1000);
export const bookmarkFolderLimit = slot("bookmark_folder", 50, 200, 500);
export const searchHistoryLimit = slot("search_history", 100, 500, 2000);
export const bioLimit = slot("bio", 500, 1000, 2000);
export const listMemberLimit = (userId: number) =>
  hasActiveSubscription(userId, "list_member_plus") ? 1000 : 500;
export const effectivePostLength = (userId: number, base: number) =>
  Math.max(base, slot("long_post", 0, 1000, 2500)(userId));
export const handleFeePercent = (sellerId: number, base: number) =>
  hasActiveSubscription(sellerId, "handle_fee_discount") ? Math.floor(base / 2) : base;

const items = Object.values(SHOP_CONFIG),
  DECORATION_GROUPS: Record<string, Record<string, string>> = Object.fromEntries(
    [
      ["name_color", "gold"],
      ["avatar_frame", "rainbow"],
      ["badge_color", "blue"],
      ["title"],
      ["profile_theme"],
      ["post_card"],
    ].map<[string, Record<string, string>]>(([g = "", premium]) => {
      const p = g === "badge_color" ? "badge_" : g + "_";
      return [
        g,
        {
          ...(premium && { premium }),
          ...(p === "badge_" && premium && { blue_badge: premium }),
          ...Object.fromEntries(
            items
              .filter((i) => i.id.startsWith(p) && !i.subscription_type)
              .map((i) => [i.id, g === "title" ? i.name.slice(3) : i.id.slice(p.length)]),
          ),
        },
      ];
    }),
  );

export const POST_DECOR = ["name_color", "avatar_frame", "badge_color", "title", "post_card"];
export const decor = (alias: string, ...groups: string[]) =>
  groups
    .map((g) => {
      const types = Object.entries(DECORATION_GROUPS[g] ?? {});
      return `(SELECT CASE s.type ${types.map(([t, v]) => `WHEN '${t}' THEN '${v}'`).join(" ")} END FROM subscriptions s WHERE s.user_id = ${alias}.id AND s.type IN (${types.map(([t]) => `'${t}'`).join(",")}) AND datetime(s.expires_at) > datetime('now') ORDER BY s.starts_at DESC, s.id DESC LIMIT 1) AS ${g}`;
    })
    .join(", ");

export const getDecorationCollection = (userId: number) => {
  try {
    return rows(
      "SELECT type, MAX(expires_at) e FROM subscriptions WHERE user_id = ? AND datetime(expires_at) > datetime('now') GROUP BY type ORDER BY type",
      userId,
    ).flatMap(({ type, e }) => {
      const [group, values] =
        (type !== "premium" &&
          Object.entries(DECORATION_GROUPS).find(([, types]) => type in types)) ||
        [];
      return group && values
        ? [
            {
              type,
              label:
                (
                  items.find(
                    (i) => (i.subscription_type ?? i.id) === type && i.duration_days < 36500,
                  ) ?? items.find((i) => i.id === type)
                )?.name ?? type,
              group,
              value: values[type],
              expires_at: e,
            },
          ]
        : [];
    });
  } catch {
    return [];
  }
};

export const subscribe = (u: number, item: ShopItem, single?: boolean) =>
  (item.grants ?? [item.subscription_type ?? item.id]).map((type) => {
    const old = one(
        "SELECT id, expires_at FROM subscriptions WHERE user_id = ? AND type = ? AND datetime(expires_at) > datetime('now') ORDER BY expires_at DESC, id DESC LIMIT 1",
        u,
        type,
      ),
      d = old ? new Date(old.expires_at) : new Date(),
      now = "strftime('%Y-%m-%d %H:%M:%f', 'now')";
    d.setDate(d.getDate() + item.duration_days);
    const expires_at = d.toISOString();
    run(
      old
        ? `UPDATE subscriptions SET starts_at = ${now}, expires_at = ?3 WHERE user_id = ?1 AND type = ?2 AND datetime(expires_at) > datetime('now')${single ? " AND id = " + old.id : ""}`
        : `INSERT INTO subscriptions (user_id, type, starts_at, expires_at) VALUES (?1, ?2, ${now}, ?3)`,
      u,
      type,
      expires_at,
    );
    if (/^(blue_badge|badge_(gold|gray|purple|pink|green)|premium)$/.test(type))
      run("UPDATE users SET is_verified = 1 WHERE id = ?", u);
    return { type, expires_at, extended: !!old };
  });
