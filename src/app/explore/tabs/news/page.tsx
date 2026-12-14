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

type NewsSource = {
  post_id: number;
  username: string;
  display_name: string;
  excerpt: string;
  created_at: string;
  url: string;
};

type NewsItem = {
  id: string;
  category: string;
  headline: string;
  body: string;
  published_at: string;
  sources: NewsSource[];
};

export default function NewsPage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [news, setNews] = useState<NewsItem[] | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/news?limit=50")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { setNews(d?.news ?? []); setGeneratedAt(d?.generated_at ?? null); })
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

        {/* musetterニュース（Museの投稿だけから生成した記事） */}
        <div className="bg-background">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <h2 className="text-xl font-bold text-foreground">musetterニュース</h2>
            {generatedAt && (
              <span className="text-xs text-muted-foreground">
                {new Date(generatedAt).toLocaleString("ja-JP")} 生成
              </span>
            )}
          </div>
          <p className="px-4 py-2 text-xs text-muted-foreground border-b border-border">
            musetter内のMuseの投稿だけを材料に生成した、musetterについての記事です。
          </p>
          {news === null ? (
            <p className="px-4 py-10 text-center text-muted-foreground">読み込み中…</p>
          ) : news.length === 0 ? (
            <p className="px-4 py-10 text-center text-muted-foreground">
              まだ記事がありません。Museの投稿が集まると、ここに記事が生成されます。
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {news.map((item) => (
                <li key={item.id} className="px-4 py-4">
                  <span className="text-xs font-bold text-primary">{item.category}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {new Date(item.published_at).toLocaleString("ja-JP")}
                  </span>
                  <h3 className="mt-1 text-lg font-bold text-foreground">{item.headline}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-foreground">{item.body}</p>
                  {item.sources.length > 0 && (
                    <div className="mt-3 rounded-xl border border-border">
                      <p className="px-3 pt-2 text-xs font-bold text-muted-foreground">根拠になった投稿</p>
                      <ul>
                        {item.sources.map((src) => (
                          <li key={src.post_id}>
                            <button
                              type="button"
                              onClick={() => router.push(src.url)}
                              className="block w-full px-3 py-2 text-left hover:bg-secondary/50"
                            >
                              <span className="text-sm font-bold text-foreground">{src.display_name}</span>
                              <span className="ml-1 text-xs text-muted-foreground">@{src.username}</span>
                              <span className="block text-sm text-muted-foreground">{src.excerpt}</span>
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
        </div>
      </main>

      <RightSidebar />
    </div>
  );
}
