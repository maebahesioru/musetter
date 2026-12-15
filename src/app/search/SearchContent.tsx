"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, MoreHorizontal, Search, X, Clock } from "lucide-react";
import Link from "next/link";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { PostCard } from "@/components/feed/PostCard";
import { parseDbDate } from "@/lib/utils/date";
import { authHeaders } from "@/lib/apiAuth";

interface SearchHistoryItem {
  query: string;
  created_at: string;
}

interface User {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
}

interface Post {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  content: string;
  image_url: string | null; image_alt?: string | null;
  created_at: string;
  likes_count: number;
  comments_count: number;
  views_count: number;
  retweets_count: number;
  isLiked?: boolean;
  isBookmarked?: boolean;
  isRetweeted?: boolean;
}

type TabType = "top" | "latest" | "accounts" | "media";

export default function SearchContent({ q }: { q?: string }) {
  const router = useRouter();
  const query = q || "";
  
  const [searchInput, setSearchInput] = useState(query);
  const [activeTab, setActiveTab] = useState<TabType>("top");
  const [users, setUsers] = useState<User[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryItem[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    setSearchInput(query);
    if (query) {
      fetchResults(query, activeTab);
      saveSearchHistory(query);
    }
  }, [query, activeTab]);

  useEffect(() => {
    fetchSearchHistory();
  }, []);

  const fetchSearchHistory = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try {
      const res = await fetch(`/api/search/history?userId=${userId}`, { headers: authHeaders() });
      if (res.ok) {
        const data = await res.json();
        setSearchHistory(data);
      }
    } catch (e) {
      console.error("Failed to fetch search history:", e);
    }
  };

  const saveSearchHistory = async (q: string) => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try {
      await fetch("/api/search/history", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ userId: parseInt(userId), query: q }),
      });
      fetchSearchHistory();
    } catch (e) {
      console.error("Failed to save search history:", e);
    }
  };

  const deleteSearchHistory = async (q?: string) => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try {
      await fetch("/api/search/history", {
        method: "DELETE",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ userId: parseInt(userId), query: q }),
      });
      if (q) {
        setSearchHistory(prev => prev.filter(h => h.query !== q));
      } else {
        setSearchHistory([]);
      }
    } catch (e) {
      console.error("Failed to delete search history:", e);
    }
  };

  const fetchResults = async (q: string, type: TabType) => {
    setLoading(true);
    try {
      const userId = localStorage.getItem("userId");
      const url = userId
        ? `/api/search?q=${encodeURIComponent(q)}&type=${type}&userId=${userId}`
        : `/api/search?q=${encodeURIComponent(q)}&type=${type}`;
      
      const res = await fetch(url, { headers: authHeaders() });
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users || []);
        setPosts(data.posts || []);
      }
    } catch (error) {
      console.error("Search error:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim()) {
      router.push(`/search?q=${encodeURIComponent(searchInput.trim())}`);
    }
  };

  const tabs: { id: TabType; label: string }[] = [
    { id: "top", label: "話題のポスト" },
    { id: "latest", label: "最新" },
    { id: "accounts", label: "アカウント" },
    { id: "media", label: "メディア" },
  ];

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />

      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px]">
        {/* モバイルヘッダー */}
        <MobileHeader title="検索" />
        {/* デスクトップヘッダー */}
        <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
          <div className="flex items-center gap-3 px-4 py-2">
            <button
              type="button"
              onClick={() => router.back()}
              className="hidden md:block rounded-full p-2 hover:bg-secondary transition-colors"
              aria-label="戻る"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            
            {/* 検索バー */}
            <form onSubmit={handleSearch} className="flex-1 relative">
              <div className="relative">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
                  <Search className="h-4 w-4 text-muted-foreground" />
                </div>
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onFocus={() => setShowHistory(true)}
                  onBlur={() => setTimeout(() => setShowHistory(false), 200)}
                  placeholder="検索"
                  className="w-full rounded-full bg-secondary py-2.5 pl-12 pr-4 text-sm outline-none border border-border focus:bg-background focus:border-primary"
                />
              </div>
              {/* 検索履歴ドロップダウン */}
              {showHistory && !query && searchHistory.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-background border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-2 border-b border-border">
                    <span className="text-sm font-bold">最近の検索</span>
                    <button
                      type="button"
                      onClick={() => deleteSearchHistory()}
                      className="text-xs text-primary hover:underline"
                    >
                      すべて削除
                    </button>
                  </div>
                  {searchHistory.map((item) => (
                    <div
                      key={item.query}
                      className="flex items-center gap-3 px-4 py-2 hover:bg-secondary/50 cursor-pointer"
                      onClick={() => {
                        setSearchInput(item.query);
                        router.push(`/search?q=${encodeURIComponent(item.query)}`);
                      }}
                    >
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      <span className="flex-1 text-sm">{item.query}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteSearchHistory(item.query);
                        }}
                        className="text-muted-foreground hover:text-foreground p-1"
                        aria-label="削除"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </form>

            <Link
              href="/search/advanced"
              className="rounded-full p-2 hover:bg-secondary transition-colors"
              aria-label="高度な検索"
            >
              <MoreHorizontal className="h-5 w-5" />
            </Link>
          </div>

          {/* タブ */}
          <div className="flex border-b border-border">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className="flex-1 py-3 text-sm font-medium hover:bg-secondary/50 transition-colors relative"
              >
                <span className={activeTab === tab.id ? "text-foreground" : "text-muted-foreground"}>
                  {tab.label}
                </span>
                {activeTab === tab.id && (
                  <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-1 bg-primary rounded-full" />
                )}
              </button>
            ))}
          </div>
        </div>

        {/* 検索結果 */}
        <div>
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">検索中...</div>
          ) : !query ? (
            <div className="p-8 text-center text-muted-foreground">
              検索キーワードを入力してください
            </div>
          ) : (
            <>
              {/* ユーザー結果（話題・最新タブで表示） */}
              {(activeTab === "top" || activeTab === "accounts") && users.length > 0 && (
                <div className="border-b border-border">
                  <h2 className="px-4 py-3 font-bold text-lg">ユーザー</h2>
                  {users.map((user) => (
                    <Link
                      key={user.id}
                      href={`/${user.username}`}
                      className="flex items-start gap-3 px-4 py-3 hover:bg-secondary/50 transition-colors"
                    >
                      <img
                        src={user.avatar_url || "/default-avatar-v3.png"}
                        alt={user.display_name}
                        className="h-10 w-10 rounded-full object-cover"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="font-bold hover:underline">{user.display_name}</span>
                            <p className="text-muted-foreground text-sm">@{user.username}</p>
                          </div>
                          <button
                            type="button"
                            className="rounded-full bg-foreground px-4 py-1.5 text-sm font-bold text-background hover:bg-foreground/90 transition-colors"
                            onClick={async (e) => {
                              e.preventDefault();
                              const userId = localStorage.getItem("userId");
                              if (!userId) {
                                alert("ログインしてください");
                                return;
                              }
                              try {
                                const res = await fetch(`/api/users/${user.id}/follow`, {
                                  method: "POST",
                                  headers: authHeaders({ "Content-Type": "application/json" }),
                                  body: JSON.stringify({ followerId: parseInt(userId) }),
                                });
                                if (res.ok) {
                                  setUsers(prev => prev.filter(u => u.id !== user.id));
                                } else {
                                  const d = await res.json().catch(() => ({}));
                                  alert(d.error || "フォローに失敗しました");
                                }
                              } catch (err) {
                                console.error("Follow error:", err);
                                alert("フォローに失敗しました");
                              }
                            }}
                          >
                            フォロー
                          </button>
                        </div>
                        {user.bio && (
                          <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{user.bio}</p>
                        )}
                      </div>
                    </Link>
                  ))}
                  {activeTab === "top" && users.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("accounts")}
                      className="w-full px-4 py-3 text-left text-primary text-sm hover:bg-secondary/50"
                    >
                      すべて表示
                    </button>
                  )}
                </div>
              )}

              {/* 投稿結果 */}
              {activeTab !== "accounts" && (
                <div>
                  {posts.length === 0 ? (
                    <div className="p-8 text-center text-muted-foreground">
                      「{query}」に一致する結果はありません
                    </div>
                  ) : (
                    posts.map((post) => (
                      <PostCard
                        key={post.id}
                        id={post.id}
                        username={post.display_name}
                        handle={post.username}
                        content={post.content}
                        imageUrl={post.image_url || undefined} imageAlt={post.image_alt || undefined}
                        timestamp={parseDbDate(post.created_at)}
                        likes={post.likes_count}
                        retweets={post.retweets_count || 0}
                        replies={post.comments_count}
                        views={post.views_count}
                        avatarUrl={post.avatar_url || undefined}
                        isLiked={post.isLiked}
                        isBookmarked={post.isBookmarked}
                        isRetweeted={post.isRetweeted}
                      />
                    ))
                  )}
                </div>
              )}

              {/* アカウントタブで投稿なし */}
              {activeTab === "accounts" && users.length === 0 && (
                <div className="p-8 text-center text-muted-foreground">
                  「{query}」に一致するユーザーはいません
                </div>
              )}
            </>
          )}
        </div>
      </main>

      <RightSidebar />
    </div>
  );
}
