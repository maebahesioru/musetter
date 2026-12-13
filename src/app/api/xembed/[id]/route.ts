import { NextResponse } from "next/server";

// X(Twitter)の投稿を FxTwitter(api.fxtwitter.com) 経由で取得して正規化する。
// X公式の埋め込み(platform.twitter.com/widgets.js)は外部スクリプト＋iframe前提で
// テーマ追従・CSP・表示速度の面で扱いにくいため、サーバ側で取得してJSONを返す。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_TTL = 10 * 60 * 1000; // 10分
const CACHE_MAX = 800;
const FETCH_TIMEOUT = 8000;

type Rec = Record<string, unknown>;

const asRec = (v: unknown): Rec => (v && typeof v === "object" ? (v as Rec) : {});
const asStr = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const asNum = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const asArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export interface XMedia {
  type: "photo" | "video" | "gif";
  url: string;
  thumbnail: string | null;
  width: number | null;
  height: number | null;
  duration: number | null;
  alt: string | null;
}

export interface XAuthor {
  name: string;
  screenName: string;
  avatar: string | null;
  verified: boolean;
  verifiedType: string | null;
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
  author: XAuthor | null;
  metrics: {
    replies: number;
    retweets: number;
    likes: number;
    quotes: number;
    bookmarks: number;
    views: number;
  };
  media: XMedia[];
  poll: XPoll | null;
  quote: XTweet | null;
  replyingTo: string | null;
  communityNote: string | null;
}

const cache = new Map<string, { data: XTweet; at: number }>();
// 削除済み・非公開のポストは 1 時間キャッシュして上流への連打を避ける
const missing = new Map<string, number>();
const MISSING_TTL = 60 * 60 * 1000;

function normalizeAuthor(raw: unknown): XAuthor | null {
  const a = asRec(raw);
  const screenName = asStr(a.screen_name);
  if (!screenName) return null;
  const avatar = asStr(a.avatar_url);
  const verification = asRec(a.verification);
  return {
    name: asStr(a.name) || screenName,
    screenName,
    avatar: avatar ? avatar.replace("_normal.", "_200x200.") : null,
    verified: Boolean(verification.verified),
    verifiedType: asStr(verification.type),
  };
}

function normalizeMedia(raw: unknown): XMedia[] {
  const media = asRec(raw);
  let list = asArr(media.all);
  if (list.length === 0) list = [...asArr(media.photos), ...asArr(media.videos)];

  const out: XMedia[] = [];
  for (const item of list.slice(0, 8)) {
    const m = asRec(item);
    const kind = asStr(m.type);
    const type: XMedia["type"] = kind === "video" ? "video" : kind === "gif" ? "gif" : "photo";

    let url = asStr(m.url);
    if (type !== "photo") {
      // 動画はビットレート最大の mp4 を選ぶ
      const mp4s = asArr(m.variants)
        .map((v) => asRec(v))
        .filter((v) => {
          const u = asStr(v.url);
          if (!u) return false;
          const ct = asStr(v.content_type);
          return ct === "video/mp4" || /\.mp4(\?|$)/i.test(u);
        });
      if (mp4s.length > 0) {
        mp4s.sort((a, b) => (asNum(b.bitrate) ?? 0) - (asNum(a.bitrate) ?? 0));
        url = asStr(mp4s[0].url) ?? url;
      }
    }
    if (!url) continue;

    out.push({
      type,
      url,
      thumbnail: asStr(m.thumbnail_url),
      width: asNum(m.width),
      height: asNum(m.height),
      duration: asNum(m.duration),
      alt: asStr(m.altText),
    });
  }
  return out;
}

function normalizePoll(raw: unknown): XPoll | null {
  const p = asRec(raw);
  const choices = asArr(p.choices);
  if (choices.length === 0) return null;
  return {
    choices: choices.map((c) => {
      const choice = asRec(c);
      return {
        label: asStr(choice.label) || "",
        count: asNum(choice.count) ?? 0,
        percentage: asNum(choice.percentage) ?? 0,
      };
    }),
    totalVotes: asNum(p.total_votes) ?? 0,
    endsAt: asStr(p.ends_at),
  };
}

function normalizeTweet(raw: unknown, depth = 0): XTweet | null {
  const t = asRec(raw);
  const id = asStr(t.id);
  if (!id) return null;
  const author = normalizeAuthor(t.author);
  const note = asRec(t.community_note);

  return {
    id,
    url: asStr(t.url) || "https://x.com/i/status/" + id,
    text: asStr(t.text) || "",
    lang: asStr(t.lang),
    createdAt: asStr(t.created_at),
    author,
    metrics: {
      replies: asNum(t.replies) ?? 0,
      retweets: asNum(t.retweets) ?? 0,
      likes: asNum(t.likes) ?? 0,
      quotes: asNum(t.quotes) ?? 0,
      bookmarks: asNum(t.bookmarks) ?? 0,
      views: asNum(t.views) ?? 0,
    },
    media: normalizeMedia(t.media),
    poll: normalizePoll(t.poll),
    quote: depth === 0 && t.quote ? normalizeTweet(t.quote, depth + 1) : null,
    replyingTo: asStr(t.replying_to),
    communityNote: asStr(note.text),
  };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!/^\d{5,25}$/.test(id)) {
    return NextResponse.json({ error: "Invalid tweet ID" }, { status: 400 });
  }

  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < CACHE_TTL) {
    return NextResponse.json(hit.data, {
      headers: { "Cache-Control": "public, max-age=300" },
    });
  }

  const missAt = missing.get(id);
  if (missAt && Date.now() - missAt < MISSING_TTL) {
    return NextResponse.json(
      { notFound: true, error: "tweet not found" },
      { headers: { "Cache-Control": "public, max-age=600" } }
    );
  }

  const endpoint = "https://api.fxtwitter.com/i/status/" + id;
  let payload: Rec | null = null;
  try {
    const res = await fetch(endpoint, {
      headers: {
        "User-Agent": "Sikotter/1.0 (+https://sikotter.hikamers.app)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
      cache: "no-store",
      redirect: "manual",
    });
    if (res.status >= 300 && res.status < 400) {
      return NextResponse.json({ error: "upstream redirect" }, { status: 502 });
    }
    payload = asRec(await res.json().catch(() => ({})));
  } catch {
    return NextResponse.json({ error: "upstream unavailable" }, { status: 502 });
  }

  const code = asNum(payload.code) ?? 0;
  if (code !== 200 || !payload.tweet) {
    // 削除・非公開・凍結などは 200 + notFound で返す。
    // 404 だとブラウザのコンソールにエラーが積もるため、呼び出し側は notFound を見て
    // 素のリンク（Xで開く）へフォールバックする。
    missing.set(id, Date.now());
    if (missing.size > CACHE_MAX) {
      const oldestMiss = Array.from(missing.entries()).sort((a, b) => a[1] - b[1]).slice(0, Math.floor(CACHE_MAX / 2));
      for (const [key] of oldestMiss) missing.delete(key);
    }
    return NextResponse.json(
      { notFound: true, error: asStr(payload.message) || "tweet not found" },
      { headers: { "Cache-Control": "public, max-age=600" } }
    );
  }

  const tweet = normalizeTweet(payload.tweet);
  if (!tweet) {
    return NextResponse.json({ error: "invalid tweet payload" }, { status: 502 });
  }

  cache.set(id, { data: tweet, at: Date.now() });
  if (cache.size > CACHE_MAX) {
    const oldest = Array.from(cache.entries())
      .sort((a, b) => a[1].at - b[1].at)
      .slice(0, Math.floor(CACHE_MAX / 2));
    for (const [key] of oldest) cache.delete(key);
  }

  return NextResponse.json(tweet, {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
