import { NextResponse } from "next/server";

import { validateAdImage } from "@/lib/adImage";
import type { RowOf } from "@/lib/db/sql";
import { checkIdempotency } from "@/lib/idempotency";
import { placeAd } from "@/lib/models/ads";
import { act, api, fail, need, page, rows, self, str, val, type In } from "@/lib/open";
import { getViewerId } from "@/lib/privacy";
import { parseStrictId } from "@/lib/queryParams";
import { checkSpam } from "@/lib/spam";
import { getAdImageUrl } from "@/lib/utils/imageProxy";

// Serve ad images through /api/proxy/image (also covers ads placed before
// this change, since the stored URL itself is not rewritten).
const show = <T extends { image_url: string | null }>(list: T[]) =>
  list.map((a) => ({ ...a, image_url: getAdImageUrl(a.image_url) }));

const ACTIVE =
  "SELECT ads.id, ads.user_id, ads.content, ads.image_url, ads.link_url, ads.status, ads.starts_at, ads.ends_at, ads.created_at, users.username, users.display_name, users.avatar_url FROM ads JOIN users ON ads.user_id = users.id WHERE ads.status = 'active' AND datetime(ads.starts_at) <= datetime('now') AND datetime(ads.ends_at) > datetime('now') ORDER BY RANDOM() LIMIT 5";
let cache: { data: RowOf<typeof ACTIVE>[]; until: number } | null = null;

export const GET = api(
  "Error fetching ads:",
  async (r, _, q) => {
    const id = q.get("userId");
    if (q.get("myAds") === "true" && id) {
      need(parseStrictId(id), "ユーザーIDが不正です");
      return show(
        rows(
          "SELECT ads.*, users.username, users.display_name, users.avatar_url FROM ads JOIN users ON ads.user_id = users.id WHERE ads.user_id = ? ORDER BY ads.created_at DESC, ads.id DESC LIMIT ? OFFSET ?",
          await self(r, id),
          ...page(q, 1000, 1000),
        ),
      );
    }
    const viewer = await getViewerId(r),
      n = viewer && val("SELECT is_verified FROM users WHERE id = ?", viewer) ? 1 : 3,
      now = Date.now();
    if (viewer === null && cache && now < cache.until)
      return NextResponse.json(show(cache.data.slice(0, n)), {
        headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
      });
    const data = rows(ACTIVE);
    if (data.length)
      cache = {
        data,
        until: Math.min(
          now + 300000,
          ...data.map((a) => Date.parse(a.ends_at.replace(" ", "T") + "Z") || Infinity),
        ),
      };
    return show(data.slice(0, n));
  },
  "Failed to fetch ads",
);

const url = (v: unknown, name: string) => {
  const raw = str(v).trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (raw.length <= 2048 && /^https?:$/.test(u.protocol)) return u.toString();
  } catch {}
  return fail(name + "URLは http:// または https:// で始まるURLを指定してください");
};

export const POST = act(
  "Error creating ad:",
  async (u, b: In<"content" | "days" | "imageUrl" | "linkUrl">, { r }) => {
    const content = str(b.content).trim(),
      days = b.days == null ? 1 : Number(b.days);
    need(content, "必須項目が不足しています");
    need(content.length <= 140, "広告文は140文字以内にしてください");
    const image = url(b.imageUrl, "画像"),
      link = url(b.linkUrl, "リンク");
    need(Number.isInteger(days) && days >= 1 && days <= 30, "days は1〜30の整数です");
    // Same spam gate as posts (score >= 90 is rejected), applied before charging.
    const spam = checkSpam(content);
    need(spam.score < 90, "スパムと判定されました。広告内容を見直してください。");
    if (image) await validateAdImage(image);
    const done = checkIdempotency(r, u, "ad_create", b);
    return done(201, () => {
      const ad = placeAd(u, content, image, link, days, "コイン");
      return {
        success: true,
        adId: ad.id,
        cost: ad.cost,
        endsAt: ad.ends_at,
        message: `広告を作成しました（${ad.cost}コイン消費）`,
      };
    });
  },
  "広告の作成に失敗しました",
);
