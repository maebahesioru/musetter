import { rows, run, saveDb } from "./db";
import { dig } from "./json";
import { isAllowedPushEndpoint } from "./pushEndpoint";

let ready = false;
export const sendPushToUser = async (u: number, payload: object) => {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT } = process.env;
  if (!publicKey || !privateKey) return;
  const list = rows(
    "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?",
    u,
  ).filter((s) => isAllowedPushEndpoint(s.endpoint));
  if (!list.length) return;
  try {
    const { default: webpush } = await import("web-push"),
      stale: string[] = [];
    if (!ready)
      webpush.setVapidDetails(VAPID_SUBJECT || "mailto:admin@musetter.com", publicKey, privateKey);
    ready = true;
    await Promise.all(
      list.map(async ({ endpoint, ...keys }) => {
        try {
          await webpush.sendNotification({ endpoint, keys }, JSON.stringify(payload), {
            timeout: 5000,
          });
        } catch (e) {
          const status = dig(e, "statusCode");
          if (status === 404 || status === 410) stale.push(endpoint);
        }
      }),
    );
    for (const s of stale) run("DELETE FROM push_subscriptions WHERE endpoint = ?", s);
    if (stale.length) saveDb();
  } catch (error) {
    console.error("Push notification failed:", error);
  }
};
