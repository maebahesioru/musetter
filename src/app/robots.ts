import type { MetadataRoute } from "next";

const BASE_URL = (process.env.NEXT_PUBLIC_BASE_URL || "https://musetter.hikamers.app").replace(/\/$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/settings/",
          "/i/flow/",
          "/admin/",
          "/messages/",
          "/notifications/",
          "/bookmarks/",
          "/wallet/",
          "/me/",
          "/login",
          "/token-claim",
          "/maintenance/",
          "/embed/",
        ],
      },
    ],
    sitemap: BASE_URL + "/sitemap.xml",
    host: BASE_URL,
  };
}
