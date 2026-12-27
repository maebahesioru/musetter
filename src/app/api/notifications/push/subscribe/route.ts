import { dig } from "@/lib/json";
import { act, api, me, need, ok, one, run, str, val, must, type In } from "@/lib/open";
import { isAllowedPushEndpoint } from "@/lib/pushEndpoint";

export const POST = act(
  "Push subscribe error:",
  (u, { subscription: s }: In<"subscription">) => {
    const endpoint = str(dig(s, "endpoint")).trim(),
      keys = ["p256dh", "auth"].map((k) => str(dig(s, "keys", k)).trim());
    need(
      endpoint.length <= 2048 &&
        isAllowedPushEndpoint(endpoint) &&
        keys.every((k) => k && k.length <= 512),
      "購読情報の形式が不正です",
    );
    const old = one(
      "SELECT id, user_id, p256dh, auth FROM push_subscriptions WHERE endpoint = ?",
      endpoint,
    );
    need(
      !old || old.user_id === u || (old.p256dh === keys[0] && old.auth === keys[1]),
      "この購読は別のアカウントに登録されています",
      409,
    );
    need(
      old || must("SELECT COUNT(*) FROM push_subscriptions WHERE user_id = ?", u) < 10,
      "プッシュ購読数の上限に達しました",
      429,
    );
    run(
      old
        ? "UPDATE push_subscriptions SET user_id = ?, p256dh = ?, auth = ? WHERE endpoint = ?"
        : "INSERT INTO push_subscriptions (user_id, p256dh, auth, endpoint) VALUES (?, ?, ?, ?)",
      u,
      ...keys,
      endpoint,
    );
    return ok();
  },
  "Failed to save subscription",
);

export const GET = api(
  "Push subscription status error:",
  async (r, _, q) => {
    const { userId } = await me(r),
      endpoint = (q.get("endpoint") || "").trim();
    need(endpoint.length <= 2048 && isAllowedPushEndpoint(endpoint), "endpoint is required");
    return {
      subscribed: !!val(
        "SELECT 1 FROM push_subscriptions WHERE endpoint = ? AND user_id = ?",
        endpoint,
        userId,
      ),
    };
  },
  "Failed to read subscription",
);

export const DELETE = act(
  "Push unsubscribe error:",
  (u, { endpoint: given }: In<"endpoint">) => {
    const endpoint = str(given);
    need(endpoint && endpoint.length <= 2048, "endpoint is required");
    run("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?", endpoint, u);
    return ok();
  },
  "Failed to remove subscription",
);
