import { validateAdImage } from "@/lib/adImage";
import { ai, fail, need, page, read, rows, text, type In } from "@/lib/ai";
import { AD_CONFIG as C } from "@/lib/db/config";
import { checkIdempotency } from "@/lib/idempotency";
import { placeAd } from "@/lib/models/ads";
import { checkSpam } from "@/lib/spam";
import { getAdImageUrl } from "@/lib/utils/imageProxy";

// Serve ad images through /api/proxy/image (also covers ads placed before
// this change, since the stored URL itself is not rewritten).
const show = <T extends { image_url: string | null }>(list: T[]) =>
  list.map((a) => ({ ...a, image_url: getAdImageUrl(a.image_url) }));

export const GET = read(60, (u, q) => {
  const a = page(q, 20, 100, "ads_", ""),
    m = page(q, 50, 200, "my_ads_");
  return {
    ads: show(
      rows(
        "SELECT a.id, a.user_id, a.content, a.image_url, a.link_url, a.ends_at, a.created_at, u.username, u.display_name, u.avatar_url FROM ads a JOIN users u ON u.id = a.user_id WHERE a.status = 'active' AND datetime(a.ends_at) > datetime('now') AND (a.starts_at IS NULL OR datetime(a.starts_at) <= datetime('now')) ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?",
        ...a,
      ),
    ),
    my_ads: show(
      rows(
        "SELECT * FROM ads WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
        u,
        ...m,
      ),
    ),
    config: C,
    ads_limit: a[0],
    ads_offset: a[1],
    my_ads_limit: m[0],
    my_ads_offset: m[1],
  };
});

const url = (v: unknown) => {
  if (typeof v !== "string" || !v.trim()) return null;
  if (v.trim().length <= 2048) {
    if (v.startsWith("/api/uploads/")) return v;
    try {
      const u = new URL(v);
      if (/^https?:$/.test(u.protocol)) return u.toString();
    } catch {}
  }
  return fail("image_url / link_url は http(s) URLかアップロードURLです");
};
export const POST = ai(
  "wallet",
  10,
  async (u, b: In<"content" | "days" | "image_url" | "link_url">, _, { r }) => {
    const idem = checkIdempotency(r, u, "ad_create", b),
      content = text(b.content),
      { days = 1 } = b;
    need(
      content && content.length <= C.MAX_CONTENT_LENGTH,
      `content は1〜${C.MAX_CONTENT_LENGTH}文字です`,
    );
    need(
      typeof days === "number" &&
        Number.isInteger(days) &&
        days >= C.MIN_DAYS &&
        days <= C.MAX_DAYS,
      `days は${C.MIN_DAYS}〜${C.MAX_DAYS}の整数です`,
    );
    const image = url(b.image_url),
      link = url(b.link_url);
    // Same spam gate as posts (score >= 90 is rejected), applied before charging.
    const spam = checkSpam(content);
    need(spam.score < 90, "スパムと判定されました。広告内容を見直してください。");
    if (image) await validateAdImage(image);
    return idem(201, () => ({ ad: placeAd(u, content, image, link, days) }));
  },
);
