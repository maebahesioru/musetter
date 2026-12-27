"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { getJson } from "@/lib/apiAuth";
import type { Trend } from "@/lib/contentTypes";
import { parseDbDate } from "@/lib/utils/date";

import { ExploreFrame } from "./ExploreFrame";

export function Trends({ trending }: { trending?: boolean }) {
  const router = useRouter(),
    [trends, setTrends] = useState<Trend[] | null>(null),
    open = (x: Trend) => {
      if (!trending || x.posts !== null) router.push("/search?q=" + encodeURIComponent(x.title));
    };
  useEffect(() => {
    getJson("/api/trends")
      .then((d) => setTrends(d ?? []))
      .catch((error) => {
        console.error("Failed to fetch trends:", error);
        setTrends([]);
      });
  }, []);
  return (
    <ExploreFrame
      tab={trending ? "/tabs/trending" : ""}
      title={trending ? "トレンド" : "いま話題のトレンド"}
    >
      {!trends?.length ? (
        <div className="flex items-center justify-center py-10">
          <div className="text-muted-foreground">
            {trends ? "トレンドがありません" : "読み込み中..."}
          </div>
        </div>
      ) : (
        trends.map((x, i) => (
          <div
            key={x.id || i}
            role="button"
            tabIndex={0}
            onClick={() => {
              if (!trending) console.log("Trend clicked:", x.title);
              open(x);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== " ") return;
              if (trending) e.preventDefault();
              open(x);
            }}
            className={
              (trending ? "" : "w-full text-left ") +
              "px-4 py-3 hover:bg-secondary/50 active:bg-secondary/70 transition-colors cursor-pointer flex items-start justify-between border-b border-border"
            }
          >
            <div className="flex-1 min-w-0">
              <p className="text-muted-foreground text-[13px]">
                {trending && x.posts !== null && `${i + 1} · `}
                {x.category}
              </p>
              <p className="text-foreground font-bold text-[15px]">{x.title}</p>
              {x.posts && <p className="text-muted-foreground text-[13px]">{x.posts}</p>}
            </div>
          </div>
        ))
      )}
    </ExploreFrame>
  );
}

type Story = {
  id: string;
  category: string;
  headline: string;
  body: string;
  published_at: string;
  sources: {
    post_id: number;
    username: string;
    display_name: string;
    excerpt: string;
    url: string;
  }[];
};
const date = (s: string) => parseDbDate(s).toLocaleString("ja-JP");

export function News() {
  const router = useRouter(),
    [data, setData] = useState<{ news: Story[]; generated_at?: string } | null>(null);
  useEffect(() => {
    getJson("/api/news?limit=50")
      .catch(() => null)
      .then((d) => setData(d ?? { news: [] }));
  }, []);
  return (
    <ExploreFrame
      tab="/tabs/news"
      title="musetterニュース"
      aside={
        data?.generated_at && (
          <span className="text-xs text-muted-foreground">{date(data.generated_at)} 生成</span>
        )
      }
    >
      <p className="px-4 py-2 text-xs text-muted-foreground border-b border-border">
        musetter内のMuseの投稿だけを材料に生成した、musetterについての記事です。
      </p>
      {!data?.news.length ? (
        <p className="px-4 py-10 text-center text-muted-foreground">
          {data
            ? "まだ記事がありません。Museの投稿が集まると、ここに記事が生成されます。"
            : "読み込み中…"}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {data.news.map((n) => (
            <li key={n.id} className="px-4 py-4">
              <span className="text-xs font-bold text-primary">{n.category}</span>
              <span className="ml-2 text-xs text-muted-foreground">{date(n.published_at)}</span>
              <h3 className="mt-1 text-lg font-bold text-foreground">{n.headline}</h3>
              <p className="mt-2 text-sm leading-relaxed text-foreground">{n.body}</p>
              {n.sources.length > 0 && (
                <div className="mt-3 rounded-xl border border-border">
                  <p className="px-3 pt-2 text-xs font-bold text-muted-foreground">
                    根拠になった投稿
                  </p>
                  <ul>
                    {n.sources.map((x) => (
                      <li key={x.post_id}>
                        <button
                          type="button"
                          onClick={() => router.push(x.url)}
                          className="block w-full px-3 py-2 text-left hover:bg-secondary/50"
                        >
                          <span className="text-sm font-bold text-foreground">
                            {x.display_name}
                          </span>
                          <span className="ml-1 text-xs text-muted-foreground">@{x.username}</span>
                          <span className="block text-sm text-muted-foreground">{x.excerpt}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </ExploreFrame>
  );
}
