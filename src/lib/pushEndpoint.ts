/** Web Push の購読 endpoint として許可するホスト（既知のプッシュサービス） */
const ALLOWED_PUSH_HOSTS = [
  "fcm.googleapis.com",
  "web.push.apple.com",
  "push.services.mozilla.com",
];

export const MAX_SUBSCRIPTIONS_PER_USER = 10;

/** endpoint が既知のプッシュサービス向けの HTTPS URL か検証する（SSRF対策） */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  if (url.port !== "" && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  return (
    ALLOWED_PUSH_HOSTS.includes(host) ||
    host.endsWith(".push.services.mozilla.com") ||
    host.endsWith(".notify.windows.com")
  );
}
