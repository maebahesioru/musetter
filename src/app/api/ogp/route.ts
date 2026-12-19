import { NextRequest, NextResponse } from "next/server";
import { assertPublicHttpUrl, fetchPublicHtml } from "@/lib/urlSafety";
import { checkRateLimit } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/middleware/auth";

// OGPキャッシュ（メモリ内、1時間有効）
const ogpCache = new Map<string, { data: OGPData; timestamp: number }>();
const OGP_CACHE_TTL = 60 * 60 * 1000; // 1時間
const MAX_HTML_BYTES = 512 * 1024;

interface OGPData {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
  favicon: string | null;
}

// OGPメタデータを取得
export async function GET(request: NextRequest) {
  try {
    const url = request.nextUrl.searchParams.get("url");
    
    if (!url) {
      return NextResponse.json({ error: "URL is required" }, { status: 400 });
    }

    if (url.length > 2048) {
      return NextResponse.json({ error: "URL is too long" }, { status: 400 });
    }

    const limited = checkRateLimit(`ogp:${getClientIp(request)}`, {
      windowMs: 60 * 1000,
      maxRequests: 30,
    });
    if (!limited.allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    // URL検証（SSRF対策: 私有IP・内部ホスト・80/443以外のポートを拒否）
    const safety = await assertPublicHttpUrl(url);
    if (!safety.ok) {
      return NextResponse.json({ error: safety.reason }, { status: 400 });
    }
    const parsedUrl = safety.url;

    // キャッシュチェック
    const cached = ogpCache.get(url);
    if (cached && Date.now() - cached.timestamp < OGP_CACHE_TTL) {
      return NextResponse.json(cached.data);
    }

    // HTMLを取得
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    let html = "";
    try {
      let response: Response;
      try {
        response = await fetchPublicHtml(url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ja,en;q=0.9",
          },
          signal: controller.signal,
        });
      } catch (fetchError) {
        // フェッチ失敗時は空のOGPデータを返す（エラーではなく）
        return NextResponse.json({
          url,
          title: null,
          description: null,
          image: null,
          siteName: parsedUrl.hostname,
          favicon: `${parsedUrl.origin}/favicon.ico`,
        });
      }

      if (!response.ok) {
        // 取得失敗時は空のOGPデータを返す（502ではなく）
        return NextResponse.json({
          url,
          title: null,
          description: null,
          image: null,
          siteName: parsedUrl.hostname,
          favicon: `${parsedUrl.origin}/favicon.ico`,
        });
      }

      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("text/html")) {
        return NextResponse.json({ error: "Not an HTML page" }, { status: 400 });
      }

      try {
        html = await readTextWithLimit(response, MAX_HTML_BYTES);
      } catch (readError) {
        if (readError instanceof Error && readError.message === "Response too large") {
          return NextResponse.json({ error: "Response too large" }, { status: 413 });
        }
        throw readError;
      }
    } finally {
      clearTimeout(timeout);
    }

    // HTMLの最初の部分だけ取得（パフォーマンス向上）
    const headMatch = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
    const headContent = headMatch ? headMatch[1] : html.slice(0, 50000);

    // OGPメタデータを抽出
    const ogpData: OGPData = {
      url,
      title: extractMeta(headContent, "og:title") || extractTitle(headContent),
      description: extractMeta(headContent, "og:description") || extractMeta(headContent, "description"),
      image: extractMeta(headContent, "og:image") || extractMeta(headContent, "twitter:image"),
      siteName: extractMeta(headContent, "og:site_name") || parsedUrl.hostname,
      favicon: extractFavicon(headContent, parsedUrl),
    };

    // 相対URLを絶対URLに変換
    if (ogpData.image && !ogpData.image.startsWith("http")) {
      ogpData.image = new URL(ogpData.image, url).href;
    }

    // キャッシュに保存
    ogpCache.set(url, { data: ogpData, timestamp: Date.now() });

    // 古いキャッシュをクリーンアップ
    if (ogpCache.size > 500) {
      const entries = Array.from(ogpCache.entries());
      entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
      entries.slice(0, 250).forEach(([key]) => ogpCache.delete(key));
    }

    return NextResponse.json(ogpData);
  } catch (error) {
    // エラー時は空のOGPデータを返す（コンソールエラーを防ぐ）
    const url = request.nextUrl.searchParams.get("url") || "";
    let hostname = "";
    try {
      hostname = new URL(url).hostname;
    } catch {
      hostname = "";
    }
    
    if (error instanceof Error && error.name !== "AbortError") {
      console.error("OGP fetch error:", error);
    }
    
    return NextResponse.json({
      url,
      title: null,
      description: null,
      image: null,
      siteName: hostname || null,
      favicon: null,
    });
  }
}

async function readTextWithLimit(response: Response, maxBytes: number): Promise<string> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new Error("Response too large");
  }

  if (!response.body) {
    return "";
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new Error("Response too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8").decode(merged);
}

function extractMeta(html: string, property: string): string | null {
  // 正規表現の二次バックトラックを避け、<meta ...> タグを線形に走査する
  const lower = html.toLowerCase();
  let pos = 0;
  while (pos < html.length) {
    const start = lower.indexOf("<meta", pos);
    if (start < 0) return null;
    const end = html.indexOf(">", start);
    if (end < 0) return null;
    const tag = html.slice(start, Math.min(end + 1, start + 4096));
    pos = end + 1;
    const attrs = new Map<string, string>();
    for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attrs.set(m[1].toLowerCase(), m[2] ?? m[3] ?? "");
    }
    if ((attrs.get("property") === property || attrs.get("name") === property) && attrs.get("content")) {
      return decodeHtmlEntities(attrs.get("content")!.slice(0, 2048));
    }
  }
  return null;
}

function extractTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return match ? decodeHtmlEntities(match[1].trim()) : null;
}

function extractFavicon(html: string, baseUrl: URL): string | null {
  // link rel="icon" を探す
  const iconMatch = html.match(/<link[^>]*rel=["'](?:shortcut )?icon["'][^>]*href=["']([^"']+)["']/i);
  if (iconMatch) {
    const href = iconMatch[1];
    return href.startsWith("http") ? href : new URL(href, baseUrl.origin).href;
  }
  // デフォルトのfavicon
  return `${baseUrl.origin}/favicon.ico`;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, "/");
}
