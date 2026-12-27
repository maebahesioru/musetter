import { NextResponse } from "next/server";

import { apiError } from "@/lib/apiResponse";
import { evict } from "@/lib/cache";
import { isRecord } from "@/lib/json";
import { type Body } from "@/lib/open";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface XMedia {
  type: "photo" | "video" | "gif";
  url: string;
  thumbnail: string | null;
  width: number | null;
  height: number | null;
  duration: number | null;
  alt: string | null;
}
export interface XPoll {
  choices: { label: string; count: number; percentage: number }[];
  totalVotes: number;
  endsAt: string | null;
}
export interface XTweet {
  id: string;
  url: string;
  text: string;
  lang: string | null;
  createdAt: string | null;
  author: {
    name: string;
    screenName: string;
    avatar: string | null;
    verified: boolean;
    verifiedType: string | null;
  } | null;
  metrics: Record<"replies" | "retweets" | "likes" | "quotes" | "bookmarks" | "views", number>;
  media: XMedia[];
  poll: XPoll | null;
  quote: XTweet | null;
  replyingTo: string | null;
  communityNote: string | null;
}

type Field =
  | "all"
  | "alt"
  | "altText"
  | "author"
  | "avatar_url"
  | "bitrate"
  | "choices"
  | "code"
  | "community_note"
  | "content_type"
  | "count"
  | "created_at"
  | "duration"
  | "ends_at"
  | "height"
  | "id"
  | "label"
  | "lang"
  | "media"
  | "message"
  | "name"
  | "percentage"
  | "poll"
  | "quote"
  | "replying_to"
  | "screen_name"
  | "text"
  | "thumbnail_url"
  | "total_votes"
  | "tweet"
  | "type"
  | "url"
  | "variants"
  | "verification"
  | "verified"
  | "width"
  | "photos"
  | "videos"
  | Metric;
type Metric = "replies" | "retweets" | "likes" | "quotes" | "bookmarks" | "views";
const rec = (v: unknown): Body<Field> => (isRecord(v) ? v : {});
const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const cache = new Map<string, { data?: XTweet | undefined; at: number }>(),
  missing: typeof cache = new Map();

const mediaOf = (raw: unknown) => {
  const { all, photos, videos } = rec(raw),
    list = arr(all);
  return (list.length ? list : [...arr(photos), ...arr(videos)])
    .slice(0, 8)
    .flatMap((x): XMedia[] => {
      const m = rec(x),
        type = m.type === "video" || m.type === "gif" ? m.type : "photo",
        [best] =
          type === "photo"
            ? []
            : arr(m.variants)
                .map(rec)
                .filter(
                  (v) =>
                    str(v.url) &&
                    (v.content_type === "video/mp4" || /\.mp4(\?|$)/i.test(str(v.url) ?? "")),
                )
                .sort((a, b) => (num(b.bitrate) ?? 0) - (num(a.bitrate) ?? 0)),
        url = str(best?.url) ?? str(m.url);
      return url
        ? [
            {
              type,
              url,
              thumbnail: str(m.thumbnail_url),
              width: num(m.width),
              height: num(m.height),
              duration: num(m.duration),
              alt: str(m.altText),
            },
          ]
        : [];
    });
};
const tweetOf = (raw: unknown, nested?: boolean): XTweet | null => {
  const t = rec(raw),
    id = str(t.id),
    a = rec(t.author),
    screenName = str(a.screen_name),
    p = rec(t.poll),
    choices = arr(p.choices).map(rec),
    n = (k: Metric) => num(t[k]) ?? 0;
  return id
    ? {
        id,
        url: str(t.url) || "https://x.com/i/status/" + id,
        text: str(t.text) || "",
        lang: str(t.lang),
        createdAt: str(t.created_at),
        author: screenName
          ? {
              name: str(a.name) || screenName,
              screenName,
              avatar: str(a.avatar_url)?.replace("_normal.", "_200x200.") ?? null,
              verified: Boolean(rec(a.verification).verified),
              verifiedType: str(rec(a.verification).type),
            }
          : null,
        metrics: {
          replies: n("replies"),
          retweets: n("retweets"),
          likes: n("likes"),
          quotes: n("quotes"),
          bookmarks: n("bookmarks"),
          views: n("views"),
        },
        media: mediaOf(t.media),
        poll: choices.length
          ? {
              choices: choices.map((c) => ({
                label: str(c.label) || "",
                count: num(c.count) ?? 0,
                percentage: num(c.percentage) ?? 0,
              })),
              totalVotes: num(p.total_votes) ?? 0,
              endsAt: str(p.ends_at),
            }
          : null,
        quote: !nested && t.quote ? tweetOf(t.quote, true) : null,
        replyingTo: str(t.replying_to),
        communityNote: str(rec(t.community_note).text),
      }
    : null;
};

export const GET = async (_: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params,
    send = <T>(data: T, age: number) =>
      NextResponse.json(data, { headers: { "Cache-Control": "public, max-age=" + age } }),
    none = (error = "tweet not found") => send({ notFound: true, error }, 600),
    hit = cache.get(id),
    miss = missing.get(id),
    put = (m: typeof cache, data?: XTweet) => {
      m.set(id, { data, at: Date.now() });
      evict(m, 800);
    };
  if (!/^\d{5,25}$/.test(id)) return apiError("Invalid tweet ID");
  if (hit && Date.now() - hit.at < 600000) return send(hit.data, 300);
  if (miss && Date.now() - miss.at < 3600000) return none();
  let payload: Body<Field>;
  try {
    const res = await fetch("https://api.fxtwitter.com/i/status/" + id, {
      headers: {
        "User-Agent": "Musetter/1.0 (+https://musetter.hikamers.app)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
      redirect: "manual",
    });
    if (res.status >= 300 && res.status < 400) return apiError("upstream redirect", 502);
    payload = rec(await res.json().catch(() => {}));
  } catch {
    return apiError("upstream unavailable", 502);
  }
  if (payload.code !== 200 || !payload.tweet) {
    put(missing);
    return none(str(payload.message) ?? undefined);
  }
  const tweet = tweetOf(payload.tweet);
  if (!tweet) return apiError("invalid tweet payload", 502);
  put(cache, tweet);
  return send(tweet, 300);
};
