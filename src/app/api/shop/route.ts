import { SHOP_CONFIG } from "@/lib/db/config";
import { checkIdempotency } from "@/lib/idempotency";
import { subscribe } from "@/lib/models/shop";
import { expireStaleBlueBadges } from "@/lib/models/verification";
import { charge, getOrCreateWallet, pay } from "@/lib/models/wallet";
import { act, api, limit, me, need, rows, type In } from "@/lib/open";

export const GET = api(
  "Shop GET error:",
  async (r) => {
    const { userId } = await me(r),
      list = rows(
        "SELECT * FROM subscriptions WHERE user_id = ? AND datetime(expires_at) > datetime('now') ORDER BY expires_at DESC",
        userId,
      ),
      subscriptions = Object.fromEntries(list.map((s) => [s.type, s]));
    if (!list.some((s) => s.type === "blue_badge")) expireStaleBlueBadges();
    return { subscriptions, balance: getOrCreateWallet(userId).balance, items: SHOP_CONFIG };
  },
  "サーバーエラー",
);

export const POST = act(
  "Shop POST error:",
  (u, b: In<"itemId">, { r }) => {
    limit(`shop:${u}`, 10, "購入処理の回数が多すぎます。しばらく待ってから再試行してください。");
    const item = Object.values(SHOP_CONFIG).find((i) => i.id === b.itemId);
    need(item && /^(subscription|bundle)$/.test(item.kind), "無効なアイテムです");
    const done = checkIdempotency(r, u, "shop_purchase", b),
      { name, price } = item;
    return done(200, () => {
      const granted = charge(u, "購入処理", () => {
        pay(
          u,
          price,
          "subscription_purchase",
          `${name}購入（${item.duration_days}日間）`,
          "コイン",
        );
        return subscribe(u, item);
      });
      return {
        success: true,
        message: `${name}を購入しました！`,
        expiresAt: granted.at(-1)?.expires_at,
      };
    });
  },
  "サーバーエラー",
);
