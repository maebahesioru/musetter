"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { MobileHeader } from "@/components/layout/MobileHeader";

const tabs = [
  { id: "for-you", label: "おすすめ", href: "/explore" },
  { id: "trending", label: "トレンド", href: "/explore/tabs/trending" },
  { id: "news", label: "ニュース", href: "/explore/tabs/news" },
];

type NewsItem = {
  title: string;
  link: string;
  source: string;
  published_at: string | null;
  description: string | null;
};

export default function NewsPage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [news, setNews] = useState<NewsItem[] | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/news?limit=50")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { setNews(d?.news ?? []); setFetchedAt(d?.fetched_at ?? null); })
      .catch(() => setNews([]));
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />

      <main className="flex-1 min-w-0 border-r border-border min-h-screen">
        <MobileHeader title="ニュース" />
        {/* 検索バー */}
        <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md px-4 pt-2 pb-0">
          <form onSubmit={handleSearch}>
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
              <input
                type="text"
                placeholder="検索"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-secondary rounded-full py-3 pl-12 pr-4 text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:bg-background"
              />
            </div>
          </form>
        </div>

        {/* タブ */}
        <div className="flex border-b border-border bg-background sticky top-14 z-10">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => router.push(tab.href)}
              className="flex-1 py-4 text-center hover:bg-secondary/50 transition-colors relative"
            >
              <span
                className={
                  tab.id === "news"
                    ? "font-bold text-foreground"
                    : "text-muted-foreground"
                }
              >
                {tab.label}
              </span>
              {tab.id === "news" && (
                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-1 bg-primary rounded-full" />
              )}
            </button>
          ))}
        </div>

        {/* ニュース一覧（NHK RSS、見出し・出典・時刻のみ） */}
        <div className="bg-background">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <h2 className="text-xl font-bold text-foreground">ニュース</h2>
            {fetchedAt && (
              <span className="text-xs text-muted-foreground">
                {new Date(fetchedAt).toLocaleString("ja-JP")} 時点
              </span>
            )}
          </div>
          {news === null ? (
            <p className="px-4 py-10 text-center text-muted-foreground">読み込み中…</p>
          ) : news.length === 0 ? (
            <p className="px-4 py-10 text-center text-muted-foreground">ニュースを取得できませんでした。</p>
          ) : (
            <ul className="divide-y divide-border">
              {news.map((item) => (
                <li key={item.link}>
                  <a href={item.link} target="_blank" rel="noopener noreferrer"
                     className="block px-4 py-3 hover:bg-secondary/50">
                    <span className="text-xs font-bold text-primary">{item.source}</span>
                    {item.published_at && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        {new Date(item.published_at).toLocaleString("ja-JP")}
                      </span>
                    )}
                    <span className="mt-1 block font-bold text-foreground">{item.title}</span>
                    {item.description && (
                      <span className="mt-1 block text-sm text-muted-foreground line-clamp-2">{item.description}</span>
                    )}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>

      <RightSidebar />
    </div>
  );
}
