/**
 * 外部画像URLをプロキシURL経由に変換する
 */
export function getProxiedImageUrl(url: string | null | undefined): string {
  if (!url || url === "N/A") {
    return "/default-avatar-v2.png";
  }

  // ローカル画像はそのまま返す
  if (url.startsWith("/") || url.startsWith("data:") || url.startsWith("blob:")) {
    return url;
  }

  // 外部画像はプロキシ経由で取得
  try {
    const urlObj = new URL(url);
    const externalDomains = [
      "pbs.twimg.com",
      "abs.twimg.com",
      "rts-pctr.c.yimg.jp",
      "video.twimg.com",
      "ton.twimg.com",
      "t.co",
      "pic.twitter.com",
      "twimg.com",
      "yimg.jp",
    ];

    const needsProxy = externalDomains.some(
      (domain) =>
        urlObj.hostname === domain || urlObj.hostname.endsWith(`.${domain}`)
    );

    if (needsProxy) {
      return `/api/proxy/image?url=${encodeURIComponent(url)}`;
    }
  } catch {
    // URLパースに失敗した場合はそのまま返す
  }

  return url;
}
