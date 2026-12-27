import webpush from "web-push";

import { requireAdmin } from "@/lib/adminAuth";
import { dig, isRecord } from "@/lib/json";
import { api, input, need, rows, run, saveDb, str, isId, type In } from "@/lib/open";
import { isAllowedPushEndpoint } from "@/lib/pushEndpoint";

const PUBLIC = process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
  PRIVATE = process.env.VAPID_PRIVATE_KEY;
if (PUBLIC && PRIVATE)
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:admin@musetter.com",
    PUBLIC,
    PRIVATE,
  );

const target = (v: unknown) => {
  const path = str(v).trim();
  if (/^\/(?!\/)/.test(path))
    try {
      const u = new URL(path, "https://musetter.invalid");
      if (u.origin === "https://musetter.invalid") return u.pathname + u.search + u.hash;
    } catch {}
  return "/notifications";
};

export const POST = api(
  "Send push notification error:",
  async (r) => {
    await requireAdmin(r);
    const { INTERNAL_API_KEY: key } = process.env,
      { userId, payload }: In<"userId" | "payload"> = await input(r),
      gone: string[] = [];
    need(!key || r.headers.get("x-internal-api-key") === key, "Unauthorized", 401);
    need(isId(userId) && isRecord(payload), "userId and payload are required");
    need(PUBLIC && PRIVATE, "Push notifications are not configured", 501);
    const all = rows(
        "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?",
        userId,
      ),
      list = all.filter((s) => isAllowedPushEndpoint(s.endpoint));
    if (!all.length) return { success: true, sent: 0, message: "No subscriptions found" };
    const { title, body, url, icon, actions } = payload,
      message = JSON.stringify({
        title,
        body,
        url: target(url),
        icon: icon || "/logo.png",
        actions: actions || [],
      });
    const sent = await Promise.all(
      list.map(async ({ endpoint, p256dh, auth }) => {
        try {
          await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, message);
          return true;
        } catch (error) {
          console.error("Push notification error:", error);
          const status = dig(error, "statusCode");
          if (status === 404 || status === 410) gone.push(endpoint);
          return false;
        }
      }),
    );
    for (const e of gone) run("DELETE FROM push_subscriptions WHERE endpoint = ?", e);
    if (gone.length) saveDb();
    return {
      success: true,
      sent: sent.filter(Boolean).length,
      failed: gone.length,
      skipped: all.length - list.length,
    };
  },
  "Failed to send push notification",
);
