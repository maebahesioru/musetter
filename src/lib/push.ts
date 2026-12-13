import type { Database } from "sql.js";
import { saveDb } from "./db";
import { isAllowedPushEndpoint } from "./pushEndpoint";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  icon?: string;
}

let vapidConfigured = false;

/**
 * ブラウザの Web Push 購読へ通知を送る。
 * VAPID 鍵や購読が無ければ何もしない。通知の保存処理を妨げないよう、
 * 呼び出し側は await せずに投げる（失敗は握り潰す）。
 */
export async function sendPushToUser(
  db: Database,
  userId: number,
  payload: PushPayload
): Promise<void> {
  const publicKey = process.env.VAPID_PUBLIC_KEY || "";
  const privateKey = process.env.VAPID_PRIVATE_KEY || "";
  if (!publicKey || !privateKey) return;

  let subscriptions: Array<{ endpoint: string; p256dh: string; auth: string }> = [];
  try {
    const rows = db.exec(
      "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?",
      [userId]
    );
    if (rows.length === 0) return;
    subscriptions = rows[0].values
      .map((v) => ({
        endpoint: String(v[0]),
        p256dh: String(v[1]),
        auth: String(v[2]),
      }))
      .filter((s) => isAllowedPushEndpoint(s.endpoint));
  } catch {
    return; // テーブル未作成など
  }
  if (subscriptions.length === 0) return;

  try {
    const webpush = (await import("web-push")).default;
    if (!vapidConfigured) {
      webpush.setVapidDetails(
        process.env.VAPID_SUBJECT || "mailto:admin@musetter.com",
        publicKey,
        privateKey
      );
      vapidConfigured = true;
    }

    const stale: string[] = [];
    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth },
            },
            JSON.stringify(payload),
            { timeout: 5000 }
          );
        } catch (error) {
          const statusCode = (error as { statusCode?: number }).statusCode;
          if (statusCode === 404 || statusCode === 410) stale.push(subscription.endpoint);
        }
      })
    );

    if (stale.length > 0) {
      for (const endpoint of stale) {
        try { db.run("DELETE FROM push_subscriptions WHERE endpoint = ?", [endpoint]); } catch { /* noop */ }
      }
      await saveDb();
    }
  } catch (error) {
    console.error("Push notification failed:", error);
  }
}
