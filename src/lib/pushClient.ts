// 端末（ブラウザ）単位のプッシュ購読の後始末。
// 共有端末でログアウトした後も前ユーザー宛の通知が届き続けるのを防ぐため、
// ログアウト時にサーバー側の購読行をこの端末の endpoint で削除する。
import { authHeaders } from "@/lib/apiAuth";

const SUBSCRIBE_ENDPOINT = "/api/notifications/push/subscribe";

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

/** この端末の PushSubscription を取得する（未対応・未購読・SW未登録なら null） */
export async function getDevicePushSubscription(): Promise<PushSubscription | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    const registration = await withTimeout(navigator.serviceWorker.ready, 3000);
    if (!registration) return null;
    return await withTimeout(registration.pushManager.getSubscription(), 3000);
  } catch {
    return null;
  }
}

/** サーバー上でこの端末の購読が現在のユーザーに紐づいているか */
export async function isDevicePushSubscribed(): Promise<boolean> {
  const subscription = await getDevicePushSubscription();
  if (!subscription) return false;
  try {
    const res = await fetch(
      `${SUBSCRIBE_ENDPOINT}?endpoint=${encodeURIComponent(subscription.endpoint)}`,
      { headers: authHeaders(), cache: "no-store" }
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { subscribed?: boolean };
    return data.subscribed === true;
  } catch {
    return false;
  }
}

/** ログアウト前に、この端末の購読行をサーバーから削除する（失敗しても続行） */
export async function detachDevicePushSubscription(): Promise<void> {
  const subscription = await getDevicePushSubscription();
  if (!subscription) return;
  try {
    await fetch(SUBSCRIBE_ENDPOINT, {
      method: "DELETE",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
  } catch {
    // ログアウト自体は妨げない
  }
}
