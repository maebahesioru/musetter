"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Heart, Repeat2, MessageCircle, UserPlus, AtSign, Settings, Coins, Quote } from "lucide-react";
import Link from "next/link";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";
import { parseDbDate } from "@/lib/utils/date";

const ITEMS_PER_PAGE = 20;

function NotificationSkeleton() {
  return (
    <div className="flex gap-3 px-4 py-3 border-b border-border animate-pulse">
      <div className="h-8 w-8 rounded-full bg-secondary flex-shrink-0" />
      <div className="flex-1 space-y-2">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-full bg-secondary" />
        </div>
        <div className="h-4 w-3/4 bg-secondary rounded" />
        <div className="h-3 w-1/4 bg-secondary rounded" />
      </div>
    </div>
  );
}

interface Notification {
  id: number;
  type: string;
  actor_id: number;
  actor_username: string;
  actor_display_name: string;
  actor_avatar_url: string | null;
  post_id: number | null;
  post_content: string | null;
  comment_id: number | null;
  comment_content: string | null;
  is_read: number;
  created_at: string;
}

const TABS = [
  { id: "all", label: "すべて" },
  { id: "mentions", label: "メンション" },
  { id: "replies", label: "返信" },
  { id: "likes", label: "いいね" },
  { id: "retweets", label: "リポスト" },
  { id: "follows", label: "フォロー" },
];

export default function NotificationsPage() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [page, setPage] = useState(1);
  const [activeTab, setActiveTab] = useState("all");
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = useCallback(async (userId: string, pageNum: number, append = false) => {
    if (pageNum === 1) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    try {
      // 認証ヘッダーを取得
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
      const accessToken = localStorage.getItem("accessToken");
      const headers: Record<string, string> = {};
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      
      const res = await fetch(`/api/notifications?userId=${userId}&page=${pageNum}&limit=${ITEMS_PER_PAGE}`, { headers });
      
      if (res.ok) {
        const data = await res.json();
        // APIレスポンスが配列であることを確認
        const notificationList = Array.isArray(data) ? data : [];
        if (append) {
          setNotifications((prev) => [...prev, ...notificationList]);
        } else {
          setNotifications(notificationList);
        }
        setHasMore(notificationList.length === ITEMS_PER_PAGE);
        
        if (pageNum === 1 && notificationList.length > 0) {
          fetch("/api/notifications", {
            method: "PATCH",
            headers: { "Content-Type": "application/json", ...headers },
            body: JSON.stringify({ userId: parseInt(userId) }),
          });
        }
      } else if (res.status === 401 || res.status === 403) {
        // 認証エラーの場合、リトライ（トークンリフレッシュ待ち）
        console.error("Authentication error:", res.status);
        // 一度だけリトライ
        if (pageNum === 1) {
          setTimeout(() => {
            const newToken = localStorage.getItem("accessToken");
            if (newToken) {
              fetchNotifications(userId, 1);
            }
          }, 1000);
        }
      }
    } catch (error) {
      console.error("Failed to fetch notifications:", error);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    // 少し遅延させてlocalStorageの値が確実に読み込まれるようにする
    const checkAuth = () => {
      const userId = localStorage.getItem("userId");
      if (userId) {
        setCurrentUserId(userId);
        fetchNotifications(userId, 1);
      } else {
        setLoading(false);
        router.replace("/?modal=login");
      }
    };
    
    // 即座にチェック
    checkAuth();
    
    // 念のため少し遅延してもう一度チェック（トークンリフレッシュ待ち）
    const timeout = setTimeout(() => {
      if (!currentUserId) {
        const userId = localStorage.getItem("userId");
        if (userId && !currentUserId) {
          setCurrentUserId(userId);
          fetchNotifications(userId, 1);
        }
      }
    }, 500);
    
    return () => clearTimeout(timeout);
  }, [fetchNotifications, router]);

  useEffect(() => {
    if (observerRef.current) {
      observerRef.current.disconnect();
    }

    observerRef.current = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !loadingMore && !loading && currentUserId) {
          const nextPage = page + 1;
          setPage(nextPage);
          fetchNotifications(currentUserId, nextPage, true);
        }
      },
      { threshold: 0.1 }
    );

    if (loadMoreRef.current) {
      observerRef.current.observe(loadMoreRef.current);
    }

    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
    };
  }, [hasMore, loadingMore, loading, page, currentUserId, fetchNotifications]);

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case "like":
        return <Heart className="h-5 w-5 text-pink-500 fill-pink-500" />;
      case "retweet":
        return <Repeat2 className="h-5 w-5 text-green-500" />;
      case "comment":
      case "reply":
        return <MessageCircle className="h-5 w-5 text-blue-500" />;
      case "follow":
        return <UserPlus className="h-5 w-5 text-primary" />;
      case "mention":
        return <AtSign className="h-5 w-5 text-primary" />;
      case "tip":
        return <Coins className="h-5 w-5 text-yellow-500" />;
      case "quote":
        return <Quote className="h-5 w-5 text-purple-500" />;
      default:
        return <Heart className="h-5 w-5 text-primary" />;
    }
  };

  const getNotificationText = (notification: Notification) => {
    switch (notification.type) {
      case "like":
        return "があなたの投稿にいいねしました";
      case "retweet":
        return "があなたの投稿をリポストしました";
      case "comment":
        return "があなたの投稿にコメントしました";
      case "reply":
        return "があなたのコメントに返信しました";
      case "follow":
        return "があなたをフォローしました";
      case "mention":
        return "があなたをメンションしました";
      case "tip":
        return "があなたにチップを送りました";
      case "quote":
        return "があなたの投稿を引用しました";
      default:
        return "からの通知";
    }
  };

  const getNotificationHref = (notification: Notification) => {
    if ((notification.type === "comment" || notification.type === "reply") && notification.comment_id) {
      return `/comment/${notification.comment_id}`;
    }
    if (notification.post_id) return `/post/${notification.post_id}`;
    return `/${notification.actor_username}`;
  };
  const filteredNotifications = notifications.filter((n) => {
    if (activeTab === "all") return true;
    if (activeTab === "mentions") return n.type === "mention";
    if (activeTab === "replies") return n.type === "comment" || n.type === "reply";
    if (activeTab === "likes") return n.type === "like";
    if (activeTab === "retweets") return n.type === "retweet";
    if (activeTab === "follows") return n.type === "follow";
    return true;
  });

  if (!currentUserId && !loading) {
    return (
      <div className="container mx-auto flex min-h-screen max-w-7xl">
        <Sidebar />
        <main className="flex-1 min-w-0 border-x border-border min-h-screen flex items-center justify-center">
          <div className="text-center">
            <p className="text-muted-foreground mb-4">ログインしてください</p>
            <Link href="/i/flow/login" className="text-primary hover:underline">
              ログイン
            </Link>
          </div>
        </main>
        <RightSidebar />
      </div>
    );
  }

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />

      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px]">
        <MobileHeader title="通知">
          <Link
            href="/settings/notifications"
            className="rounded-full p-1 hover:bg-secondary transition-colors"
            aria-label="通知設定を開く"
          >
            <Settings className="h-5 w-5" />
          </Link>
        </MobileHeader>
        <div className="sticky top-0 md:top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
          <div className="hidden md:flex items-center justify-between px-4 py-3">
            <h1 className="text-xl font-bold">通知</h1>
            <Link
              href="/settings/notifications"
              className="rounded-full p-2 hover:bg-secondary transition-colors"
              aria-label="通知設定を開く"
            >
              <Settings className="h-5 w-5" />
            </Link>
          </div>
          <div className="flex border-b border-border overflow-x-auto no-scrollbar">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 min-w-fit px-2 py-3 text-center text-sm hover:bg-secondary/50 transition-colors relative whitespace-nowrap sm:px-4 sm:text-base ${
                  activeTab === tab.id ? "font-bold" : "text-muted-foreground"
                }`}
              >
                {tab.label}
                {activeTab === tab.id && (
                  <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-1 bg-primary rounded-full" />
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-border">
          {loading ? (
            Array.from({ length: 5 }).map((_, i) => <NotificationSkeleton key={i} />)
          ) : filteredNotifications.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              通知はありません
            </div>
          ) : (
            <>
              {filteredNotifications.map((notification) => (
                <Link
                  key={notification.id}
                  href={getNotificationHref(notification)}
                  className={`flex gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors ${
                    notification.is_read === 0 ? "bg-primary/5" : ""
                  }`}
                >
                  <div className="flex-shrink-0 pt-1">
                    {getNotificationIcon(notification.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <img
                        src={notification.actor_avatar_url || "/default-avatar.png"}
                        alt={notification.actor_display_name}
                        className="h-8 w-8 rounded-full object-cover"
                      />
                    </div>
                    <p className="text-sm">
                      <span className="font-bold">{notification.actor_display_name}</span>
                      {getNotificationText(notification)}
                    </p>
                    {(notification.post_content || notification.comment_content) && (
                      <p className="text-sm text-muted-foreground mt-1 line-clamp-2">
                        {notification.post_content || notification.comment_content}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground mt-1">
                      {formatDistanceToNow(parseDbDate(notification.created_at), {
                        addSuffix: true,
                        locale: ja,
                      })}
                    </p>
                  </div>
                </Link>
              ))}
              <div ref={loadMoreRef} className="h-10">
                {loadingMore && (
                  <div className="flex justify-center py-4">
                    <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </main>

      <RightSidebar />
    </div>
  );
}
