"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Bell, BellOff } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { PostCard } from "@/components/feed/PostCard";
import { useToast } from "@/components/common/Toast";
import { parseDbDate } from "@/lib/utils/date";
import { authHeaders } from "@/lib/apiAuth";
import { safeDecodeURIComponent } from "@/lib/utils/decode";

interface Post {
  id: number;
  user_id: number;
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

export default function HashtagPage({
  params,
}: {
  params: Promise<{ tag: string }>;
}) {
  const { tag } = use(params);
  const router = useRouter();
  const { success, error: showError } = useToast();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);

  const decodedTag = safeDecodeURIComponent(tag);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const userId = localStorage.getItem("userId");
        
        // 投稿を取得
        const url = userId
          ? `/api/search?q=${encodeURIComponent("#" + decodedTag)}&type=latest&userId=${userId}`
          : `/api/search?q=${encodeURIComponent("#" + decodedTag)}&type=latest`;
        const res = await fetch(url, { headers: authHeaders() });
        if (res.ok) {
          const data = await res.json();
          setPosts(data.posts || []);
        }

        // フォロー状態を取得
        if (userId) {
          const followRes = await fetch(
            `/api/hashtags/${encodeURIComponent(decodedTag)}/follow?userId=${userId}`
          );
          if (followRes.ok) {
            const followData = await followRes.json();
            setIsFollowing(Boolean(followData.isFollowing));
          }
        }
      } catch (error) {
        console.error("Failed to fetch data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [decodedTag]);

  const handleFollowToggle = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) {
      showError("ログインしてください");
      return;
    }

    setFollowLoading(true);
    try {
      const res = await fetch(`/api/hashtags/${encodeURIComponent(decodedTag)}/follow`, {
        method: isFollowing ? "DELETE" : "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ userId: parseInt(userId) }),
      });

      if (res.ok) {
        setIsFollowing(!isFollowing);
        success(isFollowing ? "フォローを解除しました" : "フォローしました");
      } else {
        showError("処理に失敗しました");
      }
    } catch {
      showError("処理に失敗しました");
    } finally {
      setFollowLoading(false);
    }
  };

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />

      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px]">
        <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
          <div className="flex items-center gap-6 px-4 py-3">
            <button
              type="button"
              onClick={() => router.back()}
              className="rounded-full p-2 hover:bg-secondary transition-colors"
              aria-label="戻る"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="flex-1">
              <h1 className="text-xl font-bold">#{decodedTag}</h1>
              <p className="text-sm text-muted-foreground">
                {posts.length}件のポスト
              </p>
            </div>
            <button
              type="button"
              onClick={handleFollowToggle}
              disabled={followLoading}
              className={`flex items-center gap-2 px-4 py-2 rounded-full font-bold transition-colors ${
                isFollowing
                  ? "border border-border hover:border-red-500 hover:text-red-500 hover:bg-red-500/10"
                  : "bg-foreground text-background hover:bg-foreground/90"
              } disabled:opacity-50`}
            >
              {isFollowing ? (
                <>
                  <BellOff className="h-4 w-4" />
                  <span className="hidden sm:inline">フォロー中</span>
                </>
              ) : (
                <>
                  <Bell className="h-4 w-4" />
                  <span className="hidden sm:inline">フォロー</span>
                </>
              )}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-muted-foreground">読み込み中...</div>
        ) : posts.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">
            <p className="text-lg font-bold mb-2">#{decodedTag}の投稿はありません</p>
            <p className="text-sm">このハッシュタグを使った最初の投稿をしてみましょう</p>
          </div>
        ) : (
          posts.map((post) => (
            <PostCard
              key={post.id}
              id={post.id}
              userId={post.user_id}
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
      </main>

      <RightSidebar />
    </div>
  );
}
