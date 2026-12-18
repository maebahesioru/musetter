"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Heart, Repeat2, MessageCircle, UserPlus, AtSign, Coins, Quote, Gift, Mail, Trophy, BarChart3, ArrowRightLeft } from "lucide-react";
import Link from "next/link";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { MobileNav } from "@/components/layout/MobileNav";
import { formatDistanceToNow } from "date-fns";
import { useI18n } from "@/lib/context/I18nContext";
import type { MessageKey } from "@/lib/i18n";
import { DATE_FNS_LOCALES } from "@/lib/i18n/dateFns";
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
  data?: Record<string, unknown> | string | null;
}

const TABS: { id: string; labelKey: MessageKey }[] = [
  { id: "all", labelKey: "notifications.all" },
  { id: "mentions", labelKey: "notifications.mentions" },
  { id: "likes", labelKey: "notifications.likes" },
  { id: "retweets", labelKey: "notifications.reposts" },
  { id: "follows", labelKey: "notifications.follows" },
];

export default function NotificationsPage() {
  const { t, locale, formatNumber } = useI18n();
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
      const res = await fetch(`/api/ai/notifications?limit=${ITEMS_PER_PAGE}&offset=${(pageNum - 1) * ITEMS_PER_PAGE}`);
      
      if (res.ok) {
        const data = await res.json();
        // APIレスポンスが配列であることを確認
        const notificationList = Array.isArray(data?.notifications) ? data.notifications : [];
        if (append) {
          setNotifications((prev) => [...prev, ...notificationList]);
        } else {
          setNotifications(notificationList);
        }
        setHasMore(notificationList.length === ITEMS_PER_PAGE);
        
        if (pageNum === 1 && notificationList.length > 0) {
          fetch("/api/ai/notifications", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ all: true }),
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
    const checkAuth = async () => {
      const res = await fetch("/api/ai/session").catch(() => null);
      if (res?.ok) {
        const data = await res.json();
        setCurrentUserId(String(data.user.userId));
        localStorage.setItem("userId", String(data.user.userId));
        localStorage.setItem("username", data.user.username);
        localStorage.setItem("displayName", data.user.displayName);
        fetchNotifications(String(data.user.userId), 1);
      } else {
        setLoading(false);
        router.replace("/login");
      }
    };
    
    // 即座にチェック
    checkAuth();
    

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
      case "gift":
        return <Gift className="h-5 w-5 text-pink-500" />;
      case "comment_like":
        return <Heart className="h-5 w-5 text-pink-500 fill-pink-500" />;
      case "comment_retweet":
        return <Repeat2 className="h-5 w-5 text-green-500" />;
      case "handle_sale":
        return <ArrowRightLeft className="h-5 w-5 text-amber-500" />;
      case "transfer":
        return <Coins className="h-5 w-5 text-yellow-500" />;
      case "dm":
        return <Mail className="h-5 w-5 text-blue-500" />;
      case "bet_result":
        return <Trophy className="h-5 w-5 text-amber-500" />;
      case "poll_ended":
        return <BarChart3 className="h-5 w-5 text-primary" />;
      case "quote":
        return <Quote className="h-5 w-5 text-purple-500" />;
      default:
        return <Heart className="h-5 w-5 text-primary" />;
    }
  };

  const getNotificationText = (notification: Notification) => {
    switch (notification.type) {
      case "like":
        return t("notifications.likedPost");
      case "retweet":
        return t("notifications.repostedPost");
      case "comment":
        return t("notifications.commentedPost");
      case "reply":
        return t("notifications.repliedComment");
      case "follow":
        return t("notifications.followedYou");
      case "mention":
        return t("notifications.mentionedYou");
      case "tip":
        return t("notifications.tippedYou");
      case "gift":
        return t("notifications.giftedYou");
      case "quote":
        return t("notifications.quotedPost");
      case "comment_like":
        return t("notifications.likedComment");
      case "comment_retweet":
        return t("notifications.repostedComment");
      case "handle_sale": {
        const d = typeof notification.data === "object" && notification.data ? notification.data : {};
        return t("notifications.boughtHandle", { handle: String(d.handle ?? ""), amount: formatNumber(Number(d.received ?? 0)) });
      }
      case "transfer": {
        const d = typeof notification.data === "object" && notification.data ? notification.data : {};
        return t("notifications.receivedTransfer", { amount: formatNumber(Number(d.amount ?? 0)) });
      }
      case "dm":
        return t("notifications.dmReceived");
      case "bet_result": {
        const d = typeof notification.data === "object" && notification.data ? notification.data : {};
        return d.status === "won"
          ? t("notifications.betWon", { amount: formatNumber(Number(d.payout ?? 0)) })
          : t("notifications.betLost");
      }
      case "poll_ended": {
        const d = typeof notification.data === "object" && notification.data ? notification.data : {};
        return t("notifications.pollEnded", { count: formatNumber(Number(d.total_votes ?? 0)) });
      }
      default:
        return t("notifications.fromUser");
    }
  };

  const getNotificationHref = (notification: Notification) => {
    if (notification.type === "dm") return "/messages";
    if ((notification.type === "comment" || notification.type === "reply" || notification.type === "comment_like" || notification.type === "comment_retweet") && notification.comment_id) {
      return `/comment/${notification.comment_id}`;
    }
    if (notification.post_id) return `/post/${notification.post_id}`;
    return `/${notification.actor_username}`;
  };
  const filteredNotifications = notifications.filter((n) => {
    if (activeTab === "all") return true;
    if (activeTab === "mentions") return n.type === "mention" || n.type === "comment" || n.type === "reply";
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
            <p className="text-muted-foreground mb-4">{t("notifications.loginPrompt")}</p>
            <Link href="/login" className="text-primary hover:underline">
              {t("common.login")}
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

      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] pb-14 md:pb-0">
        <MobileHeader title={t("notifications.title")}>
        </MobileHeader>
        <div className="sticky top-0 md:top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
          <div className="hidden md:flex items-center justify-between px-4 py-3">
            <h1 className="text-xl font-bold">{t("notifications.title")}</h1>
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
                {t(tab.labelKey)}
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
              {t("notifications.empty")}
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
                        src={notification.actor_avatar_url || "/default-avatar-v3.png"}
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
                        locale: DATE_FNS_LOCALES[locale],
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
      <MobileNav />
    </div>
  );
}
