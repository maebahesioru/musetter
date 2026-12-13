import { NextRequest, NextResponse } from "next/server";
import { safeDecodeURIComponent } from "@/lib/utils/decode";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("url");

  if (!url || url.length > 2048) {
    return NextResponse.json({ error: "URL is required" }, { status: 400 });
  }

  try {
    // URLをデコード
    const decodedUrl = safeDecodeURIComponent(url);

    // 許可するドメインのリスト
    const allowedDomains = [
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

    const urlObj = new URL(decodedUrl);
    const isAllowed = allowedDomains.some(
      (domain) =>
        urlObj.hostname === domain || urlObj.hostname.endsWith(`.${domain}`)
    );

    if (!isAllowed) {
      return NextResponse.json({ error: "Domain not allowed" }, { status: 403 });
    }

    // リダイレクト先も許可ドメインのみに限定する（内部ホストへの踏み台化を防ぐ）
    const isAllowedUrl = (candidate: string) => {
      try {
        const u = new URL(candidate);
        if (!["http:", "https:"].includes(u.protocol)) return false;
        return allowedDomains.some(
          (domain) => u.hostname === domain || u.hostname.endsWith(`.${domain}`)
        );
      } catch {
        return false;
      }
    };

    let targetUrl = decodedUrl;
    let response: Response | null = null;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    for (let hop = 0; hop < 3; hop++) {
      if (!isAllowedUrl(targetUrl)) {
        return NextResponse.json({ error: "Domain not allowed" }, { status: 403 });
      }
      response = await fetch(targetUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "image/*,*/*;q=0.8",
          Referer: "https://x.com/",
        },
        redirect: "manual",
        signal: controller.signal,
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) break;
        targetUrl = new URL(location, targetUrl).toString();
        continue;
      }
      break;
    }
    clearTimeout(timeout);
    if (!response) {
      return NextResponse.json({ error: "Failed to fetch image" }, { status: 502 });
    }

    if (!response.ok) {
      // 上流が 404 等を返した場合は画像が無いだけなので 404 を返す（500 にしない）
      return NextResponse.json(
        { error: "Failed to fetch image" },
        { status: response.status === 404 ? 404 : 502 }
      );
    }

    // 画像以外（HTML 等）を同一オリジンから返すと XSS の足場になるため拒否する。
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (!contentType.startsWith("image/") || contentType.includes("svg")) {
      return NextResponse.json({ error: "Unsupported content type" }, { status: 415 });
    }

    const declaredLength = Number(response.headers.get("content-length") || "0");
    if (declaredLength > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: "Image too large" }, { status: 413 });
    }

    // content-length を信用せず、読み取り自体にも上限を掛ける（無制限メモリ消費の防止）。
    const reader = response.body?.getReader();
    if (!reader) {
      return NextResponse.json({ error: "Failed to fetch image" }, { status: 502 });
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_IMAGE_BYTES) {
        await reader.cancel().catch(() => {});
        return NextResponse.json({ error: "Image too large" }, { status: 413 });
      }
      chunks.push(value);
    }

    return new NextResponse(Buffer.concat(chunks), {
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(total),
        "Cache-Control": "public, max-age=86400",
        "Cross-Origin-Resource-Policy": "cross-origin",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    // 取得失敗は「画像が存在しない」扱い（ブラウザ側の onError で既定アバターへ）
    console.warn("Image proxy error:", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: "Failed to proxy image" },
      { status: 404 }
    );
  }
}
