"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Settings2, Check } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { PostCard } from "@/components/feed/PostCard";
import { cn } from "@/lib/utils";
import { parseDbDate } from "@/lib/utils/date";

interface QuotedPost {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  content: string;
  created_at: string;
}

interface Post {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  content: string;
  image_url: string | null; image_alt?: string | null;
  quoted_post?: QuotedPost | null;
  created_at: string;
  likes_count: number;
  comments_count: number;
  views_count: number;
  retweets_count: number;
  isLiked?: boolean;
  isBookmarked?: boolean;
  isRetweeted?: boolean;
}

interface RetweetUser {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
}

export default function QuotesPage({ id }: { id: string }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"quotes" | "reposts">("quotes");
  const [quotes, setQuotes] = useState<Post[]>([]);
  const [repostUsers, setRepostUsers] = useState<RetweetUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [sortBy, setSortBy] = useState<"relevant" | "latest">("relevant");
  const sortMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const userId = localStorage.getItem("userId");
        
        if (activeTab === "quotes") {
          const url = userId 
            ? `/api/posts/${id}/quotes?userId=${userId}&sort=${sortBy}` 
            : `/api/posts/${id}/quotes?sort=${sortBy}`;
          const res = await fetch(url);
          if (res.ok) {
            const data = await res.json();
            setQuotes(data);
          }
        } else {
          const url = `/api/posts/${id}/retweet/users?sort=${sortBy}`;
          const res = await fetch(url);
          if (res.ok) {
            const data = await res.json();
            setRepostUsers(data);
          }
        }
      } catch (error) {
        console.error("Failed to fetch data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [id, activeTab, sortBy]);

  // メニュー外クリックで閉じる
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(event.target as Node)) {
        setShowSortMenu(false);
      }
    };

    if (showSortMenu) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showSortMenu]);

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />

      <main className="flex-1 min-w-0 border-r border-border min-h-screen">
        {/* ヘッダー */}
        <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => router.back()}
                className="rounded-full p-2 hover:bg-secondary transition-colors"
                aria-label="戻る"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <h1 className="text-xl font-bold">ポストのエンゲージメント</h1>
            </div>
            <div className="relative" ref={sortMenuRef}>
              <button
                type="button"
                onClick={() => setShowSortMenu(!showSortMenu)}
                className="rounded-full p-2 hover:bg-secondary transition-colors"
                aria-label="設定"
              >
                <Settings2 className="h-5 w-5" />
              </button>

              {/* ソートメニュー */}
              {showSortMenu && (
                <div 
                  className="absolute right-0 top-full mt-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap min-w-[280px] max-w-[calc(100vw-2rem)] dropdown-menu"
                >
                  <div className="px-4 py-2 text-sm font-bold text-muted-foreground">
                    エンゲージメントを並べ替え
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSortBy("relevant");
                      setShowSortMenu(false);
                    }}
                    className="flex items-center justify-between w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
                  >
                    <span>話題のポスト</span>
                    {sortBy === "relevant" && <Check className="h-5 w-5 text-[#1d9bf0]" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSortBy("latest");
                      setShowSortMenu(false);
                    }}
                    className="flex items-center justify-between w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
                  >
                    <span>最新</span>
                    {sortBy === "latest" && <Check className="h-5 w-5 text-[#1d9bf0]" />}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* タブ */}
          <div className="flex border-b border-border">
            <button
              type="button"
              onClick={() => setActiveTab("quotes")}
              className="flex h-14 flex-1 items-center justify-center hover:bg-secondary/50 transition-colors"
            >
              <div className="relative flex h-full items-center">
                <span className={cn("font-bold", activeTab === "quotes" ? "text-foreground" : "text-muted-foreground")}>
                  引用
                </span>
                {activeTab === "quotes" && (
                  <div className="absolute bottom-0 h-1 w-full rounded-full bg-[#1d9bf0]" />
                )}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("reposts")}
              className="flex h-14 flex-1 items-center justify-center hover:bg-secondary/50 transition-colors"
            >
              <div className="relative flex h-full items-center">
                <span className={cn("font-bold", activeTab === "reposts" ? "text-foreground" : "text-muted-foreground")}>
                  リポスト
                </span>
                {activeTab === "reposts" && (
                  <div className="absolute bottom-0 h-1 w-full rounded-full bg-[#1d9bf0]" />
                )}
              </div>
            </button>
          </div>
        </div>

        {/* コンテンツ */}
        <div>
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">読み込み中...</div>
          ) : activeTab === "quotes" ? (
            quotes.length === 0 ? (
              <div className="p-8">
                <h2 className="text-2xl font-bold text-foreground mb-2">まだ引用されていません</h2>
                <p className="text-muted-foreground">
                  このポストを引用したすべてのユーザーのリストがここに表示されます。
                </p>
              </div>
            ) : (
              quotes.map((post) => (
                <PostCard
                  key={post.id}
                  id={post.id}
                  username={post.display_name}
                  handle={post.username}
                  content={post.content}
                  imageUrl={post.image_url || undefined} imageAlt={post.image_alt || undefined}
                  quotedPost={post.quoted_post}
                  timestamp={parseDbDate(post.created_at)}
                  likes={post.likes_count}
                  retweets={post.retweets_count || 0}
                  replies={post.comments_count}
                  views={post.views_count}
                  avatarUrl={post.avatar_url || undefined}
                  verified={false}
                  isLiked={post.isLiked}
                  isBookmarked={post.isBookmarked}
                  isRetweeted={post.isRetweeted}
                />
              ))
            )
          ) : (
            repostUsers.length === 0 ? (
              <div className="p-8">
                <h2 className="text-2xl font-bold text-foreground mb-2">まだリポストされていません</h2>
                <p className="text-muted-foreground">
                  このポストをリポストしたすべてのユーザーのリストがここに表示されます。
                </p>
              </div>
            ) : (
              repostUsers.map((user) => (
                <div
                  key={user.id}
                  className="flex items-start gap-3 px-4 py-3 border-b border-border hover:bg-secondary/50 transition-colors cursor-pointer"
                  onClick={() => router.push(`/${user.username}`)}
                >
                  <img
                    src={user.avatar_url || "/default-avatar-v3.png"}
                    alt={user.display_name}
                    className="h-10 w-10 rounded-full object-cover"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="font-bold text-foreground truncate">{user.display_name}</span>
                    </div>
                    <p className="text-muted-foreground text-sm">@{user.username}</p>
                    {user.bio && (
                      <p className="text-foreground text-sm mt-1 line-clamp-2">{user.bio}</p>
                    )}
                  </div>
                </div>
              ))
            )
          )}
        </div>
      </main>

      <RightSidebar />
    </div>
  );
}
