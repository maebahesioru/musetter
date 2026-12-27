import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import { readBytes } from "./body";
import { cleanMedia, type MediaType } from "./media";
import { fail, Halt, need, oneOf } from "./route";
import { isPrivateHost } from "./utils/imageProxy";

// Creation-time validation for external ad images. Mirrors the image
// proxy's limits (10s timeout, 10MB max, redirects followed with every
// hop re-checked) and reuses the upload pipeline's cleanMedia for
// content-type / dimension checks (JPEG・PNG・GIF・WebP, max 10000px per
// side, max 30MP), so an ad cannot bypass the 5MB upload limit with an
// arbitrary external URL, nor point at a non-image payload. Hosts that
// resolve to private / loopback addresses are refused (SSRF guard).
// Local uploads (already validated at upload time) and videos (not served
// through the image proxy) are out of scope and skipped.
const MAX_BYTES = 10 * 1024 * 1024,
  TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const satisfies MediaType[];

const assertPublic = async (u: URL) => {
  need(/^https?:$/.test(u.protocol), "画像URLは http:// または https:// のみ対応しています");
  need(!isPrivateHost(u.hostname), "画像URLのホストが許可されていません");
  if (isIP(u.hostname)) return;
  const addrs = await lookup(u.hostname, { all: true }).catch(() =>
    fail("画像URLのホストを解決できませんでした"),
  );
  need(
    addrs.length > 0 && addrs.every((a) => !isPrivateHost(a.address)),
    "画像URLのホストが許可されていません",
  );
};

const fetchHop = async (url: string, signal: AbortSignal, hop = 0): Promise<void> => {
  await assertPublic(new URL(url));
  const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "image/*,*/*;q=0.8",
      },
      redirect: "manual",
      signal,
    }),
    location = res.status >= 300 && res.status < 400 && res.headers.get("location");
  if (location) {
    need(hop < 3, "画像URLのリダイレクトが多すぎます");
    return fetchHop(new URL(location, url).toString(), signal, hop + 1);
  }
  need(res.ok, "画像URLにアクセスできませんでした");
  const type = (res.headers.get("content-type")?.split(";")[0] ?? "").trim().toLowerCase();
  need(oneOf(type, ...TYPES), "広告画像はJPEG / PNG / GIF / WebPのみ対応しています（SVG不可）");
  const bytes =
    (await readBytes(res, MAX_BYTES)) ?? fail("広告画像が大きすぎます（上限: 10MB）", 413);
  cleanMedia(bytes, type);
};

export const validateAdImage = async (image: string | null) => {
  if (!image || image.startsWith("/") || /\.(mp4|webm|mov|avi)(\?|#|$)/i.test(image)) return;
  const stop = new AbortController(),
    timer = setTimeout(() => stop.abort(), 10000);
  try {
    await fetchHop(image, stop.signal);
  } catch (e) {
    if (e instanceof Halt) throw e;
    fail(
      e instanceof Error && e.name === "AbortError"
        ? "画像の取得がタイムアウトしました"
        : "画像を取得できませんでした",
    );
  } finally {
    clearTimeout(timer);
  }
};
