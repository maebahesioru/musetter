export const isProxied = (host: string) =>
  /(^|\.)(twimg\.com|yimg\.jp|t\.co|pic\.twitter\.com)$/.test(host);
export const getProxiedImageUrl = (url?: string | null) => {
  if (!url || url === "N/A") return "/default-avatar-v3.png";
  try {
    if (!/^(\/|data:|blob:)/.test(url) && isProxied(new URL(url).hostname))
      return "/api/proxy/image?url=" + encodeURIComponent(url);
  } catch {}
  return url;
};

// Loopback / private / link-local hosts must never be fetched server-side,
// even when the URL was registered by a user (SSRF guard for the ad proxy
// and for ad-image validation at creation time).
export const isPrivateHost = (host: string) => {
  const h = host
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local")) return true;
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]),
      b = Number(v4[2]);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 240
    );
  }
  if (h.includes(":")) return h === "::1" || h === "::" || /^fe[89ab]/.test(h) || /^f[cd]/.test(h);
  return false;
};

// Ads accept arbitrary external image URLs, so they cannot use the
// allowlist-based getProxiedImageUrl. Route them through the image proxy
// instead: the proxy only serves URLs that are registered as an ad's
// image_url, and re-checks size / content-type on every fetch, so swapping
// the file at the origin after placement no longer changes what is shown
// beyond an image of at most 10MB. Local uploads and videos are left
// untouched (the proxy is image-only).
export const getAdImageUrl = (url?: string | null) => {
  if (!url) return url ?? null;
  try {
    if (/^https?:$/.test(new URL(url).protocol) && !/\.(mp4|webm|mov|avi)(\?|#|$)/i.test(url))
      return "/api/proxy/image?url=" + encodeURIComponent(url);
  } catch {}
  return url;
};
