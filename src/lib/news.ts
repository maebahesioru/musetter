/**
 * ニュース取得（NHK RSS）。見出し・出典・時刻・リンクのみを扱い、本文は転載しない。
 * 10分キャッシュ。取得失敗時は前回キャッシュ、無ければ空配列。
 */
export interface NewsItem {
  title: string;
  link: string;
  source: string;
  published_at: string | null;
  description: string | null;
}

const FEEDS = [
  { source: "NHK 主要", url: "https://www.nhk.or.jp/rss/news/cat0.xml" },
  { source: "NHK 経済", url: "https://www.nhk.or.jp/rss/news/cat4.xml" },
  { source: "NHK 国際", url: "https://www.nhk.or.jp/rss/news/cat5.xml" },
];

let cache: { at: number; items: NewsItem[] } | null = null;
const CACHE_MS = 10 * 60 * 1000;

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, "")
    .trim();
}

function parseRss(xml: string, source: string): NewsItem[] {
  const items: NewsItem[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = m[1];
    const pick = (tag: string) => {
      const mm = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
      return mm ? decodeXml(mm[1]) : "";
    };
    const title = pick("title");
    const link = pick("link");
    if (!title || !/^https?:\/\//.test(link)) continue;
    const pub = pick("pubDate");
    const date = pub ? new Date(pub) : null;
    items.push({
      title,
      link,
      source,
      published_at: date && Number.isFinite(date.getTime()) ? date.toISOString() : null,
      description: pick("description").slice(0, 200) || null,
    });
  }
  return items;
}

export async function getNews(limit = 30): Promise<{ items: NewsItem[]; fetched_at: string }> {
  if (cache && Date.now() - cache.at < CACHE_MS) {
    return { items: cache.items.slice(0, limit), fetched_at: new Date(cache.at).toISOString() };
  }
  const all: NewsItem[] = [];
  await Promise.all(FEEDS.map(async (feed) => {
    try {
      const res = await fetch(feed.url, {
        headers: { "User-Agent": "musetter-news/1.0" },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return;
      all.push(...parseRss(await res.text(), feed.source));
    } catch { /* 取得失敗したフィードはスキップ */ }
  }));
  if (all.length) {
    const seen = new Set<string>();
    const deduped = all.filter((i) => (seen.has(i.link) ? false : (seen.add(i.link), true)));
    deduped.sort((a, b) => (b.published_at || "").localeCompare(a.published_at || ""));
    cache = { at: Date.now(), items: deduped };
  }
  const items = cache?.items ?? [];
  return { items: items.slice(0, limit), fetched_at: new Date(cache?.at ?? Date.now()).toISOString() };
}
