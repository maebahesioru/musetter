import { NextRequest } from "next/server";

import { getClientIp } from "@/lib/auth";
import { readTextLimited } from "@/lib/body";
import { evict } from "@/lib/cache";
import type { OGPData } from "@/lib/contentTypes";
import { apiError, fail, guard, limit, need } from "@/lib/open";
import { assertPublicHttpUrl, fetchPublicHtml } from "@/lib/urlSafety";

const cache = new Map<string, { data: OGPData; at: number }>();
const blank = (url: string, siteName: string | null, favicon: string | null) => ({
  url,
  title: null,
  description: null,
  image: null,
  siteName,
  favicon,
});
const decode = (s: string) =>
  (
    [
      ["amp", "&"],
      ["lt", "<"],
      ["gt", ">"],
      ["quot", '"'],
      ["#39", "'"],
      ["#x27", "'"],
      ["#x2F", "/"],
    ] as const
  ).reduce((t, [k, v]) => t.replaceAll(`&${k};`, v), s);
const meta = (html: string, ...names: string[]) => {
  const lower = html.toLowerCase();
  for (const name of names)
    for (let pos = 0; ;) {
      const start = lower.indexOf("<meta", pos),
        end = html.indexOf(">", start);
      if (pos >= html.length || start < 0 || end < 0) break;
      const a = new Map(
          Array.from(
            html
              .slice(start, Math.min(end + 1, start + 4096))
              .matchAll(/([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g),
            ([, key = "", quoted, bare]) => [key.toLowerCase(), quoted ?? bare],
          ),
        ),
        content = a.get("content");
      pos = end + 1;
      if ((a.get("property") === name || a.get("name") === name) && content)
        return decode(content.slice(0, 2048));
    }
  return null;
};

export const GET = (r: NextRequest) => {
  const url = r.nextUrl.searchParams.get("url") || "";
  return guard(
    async () => {
      need(url, "URL is required");
      need(url.length <= 2048, "URL is too long");
      limit(`ogp:${getClientIp(r)}`, 30, "Too many requests");
      const safe = await assertPublicHttpUrl(url),
        old = cache.get(url);
      if (!safe.ok) return fail(safe.reason);
      if (old && Date.now() - old.at < 3600000) return old.data;
      const { hostname, origin } = safe.url,
        icon = origin + "/favicon.ico",
        res = await fetchPublicHtml(url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ja,en;q=0.9",
          },
          signal: AbortSignal.timeout(8000),
        }).catch(() => null);
      if (!res?.ok) return blank(url, hostname, icon);
      need((res.headers.get("content-type") || "").includes("text/html"), "Not an HTML page");
      const html = (await readTextLimited(res, 512 * 1024)) ?? fail("Response too large", 413),
        head = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? html.slice(0, 50000),
        title = head.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1],
        href = head.match(
          /<link[^>]*rel=["'](?:shortcut )?icon["'][^>]*href=["']([^"']+)["']/i,
        )?.[1],
        image = meta(head, "og:image", "twitter:image"),
        data = {
          url,
          title: meta(head, "og:title") || (title ? decode(title.trim()) : null),
          description: meta(head, "og:description", "description"),
          image: image && !image.startsWith("http") ? new URL(image, url).href : image,
          siteName: meta(head, "og:site_name") || hostname,
          favicon: !href ? icon : href.startsWith("http") ? href : new URL(href, origin).href,
        };
      cache.set(url, { data, at: Date.now() });
      evict(cache, 500);
      return data;
    },
    apiError,
    (error) => {
      if (error instanceof Error && error.name !== "AbortError")
        console.error("OGP fetch error:", error);
      return Response.json(blank(url, (URL.canParse(url) && new URL(url).hostname) || null, null));
    },
  );
};
