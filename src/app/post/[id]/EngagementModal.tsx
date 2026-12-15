"use client";

import { useState, useEffect } from "react";
import { X, ThumbsUp, ThumbsDown, Eye, BadgeCheck } from "lucide-react";
import Link from "next/link";
import { parseDbDate } from "@/lib/utils/date";

interface User {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified: number;
  liked_at?: string;
  disliked_at?: string;
  last_viewed_at?: string;
  view_count?: number;
}

type TabType = "likes" | "dislikes" | "views";

interface EngagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  postId: number;
  initialTab?: TabType;
}

export function EngagementModal({ isOpen, onClose, postId, initialTab = "likes" }: EngagementModalProps) {
  const [activeTab, setActiveTab] = useState<TabType>(initialTab);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;

    const fetchUsers = async () => {
      setLoading(true);
      try {
        const accessToken = localStorage.getItem("accessToken");
        const headers: Record<string, string> = {};
        if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;

        let endpoint = "";
        if (activeTab === "likes") {
          endpoint = `/api/posts/${postId}/likes/users`;
        } else if (activeTab === "dislikes") {
          endpoint = `/api/posts/${postId}/dislikes/users`;
        } else {
          endpoint = `/api/posts/${postId}/views/users`;
        }

        const res = await fetch(endpoint, { headers });
        if (res.ok) {
          setUsers(await res.json());
        } else {
          setUsers([]);
        }
      } catch (error) {
        console.error("Failed to fetch users:", error);
        setUsers([]);
      } finally {
        setLoading(false);
      }
    };

    fetchUsers();
  }, [isOpen, activeTab, postId]);

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "";
    const date = parseDbDate(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days = Math.floor(hours / 24);

    if (hours < 1) return "1時間以内";
    if (hours < 24) return `${hours}時間前`;
    if (days < 7) return `${days}日前`;
    return date.toLocaleDateString("ja-JP", { month: "short", day: "numeric" });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-background rounded-2xl w-full max-w-md max-h-[80vh] flex flex-col">
        {/* ヘッダー */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-xl font-bold">エンゲージメント</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 hover:bg-secondary transition-colors"
            aria-label="閉じる"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* タブ */}
        <div className="flex border-b border-border">
          <button
            type="button"
            onClick={() => setActiveTab("likes")}
            className={`flex-1 py-3 text-center font-medium transition-colors relative ${
              activeTab === "likes" ? "text-primary" : "text-muted-foreground hover:bg-secondary/50"
            }`}
          >
            <div className="flex items-center justify-center gap-1">
              <ThumbsUp className="h-4 w-4" />
              <span>抜ける</span>
            </div>
            {activeTab === "likes" && (
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("dislikes")}
            className={`flex-1 py-3 text-center font-medium transition-colors relative ${
              activeTab === "dislikes" ? "text-primary" : "text-muted-foreground hover:bg-secondary/50"
            }`}
          >
            <div className="flex items-center justify-center gap-1">
              <ThumbsDown className="h-4 w-4" />
              <span>ﾀﾀﾅｲ</span>
            </div>
            {activeTab === "dislikes" && (
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("views")}
            className={`flex-1 py-3 text-center font-medium transition-colors relative ${
              activeTab === "views" ? "text-primary" : "text-muted-foreground hover:bg-secondary/50"
            }`}
          >
            <div className="flex items-center justify-center gap-1">
              <Eye className="h-4 w-4" />
              <span>閲覧者</span>
            </div>
            {activeTab === "views" && (
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
            )}
          </button>
        </div>

        {/* ユーザーリスト */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">読み込み中...</div>
          ) : users.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              {activeTab === "likes" && "まだ抜けるがありません"}
              {activeTab === "dislikes" && "まだﾀﾀﾅｲがありません"}
              {activeTab === "views" && "まだ閲覧者がいません"}
            </div>
          ) : (
            users.map((user) => (
              <Link
                key={user.id}
                href={`/${user.username}`}
                onClick={onClose}
                className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors"
              >
                <img
                  src={user.avatar_url || "/default-avatar-v2.png"}
                  alt=""
                  className="h-10 w-10 rounded-full object-cover"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="font-bold truncate">{user.display_name}</span>
                    {user.is_verified === 1 && (
                      <BadgeCheck className="h-4 w-4 text-primary flex-shrink-0" />
                    )}
                  </div>
                  <p className="text-muted-foreground text-sm">@{user.username}</p>
                </div>
                <div className="text-right text-sm text-muted-foreground">
                  {activeTab === "likes" && formatDate(user.liked_at)}
                  {activeTab === "dislikes" && formatDate(user.disliked_at)}
                  {activeTab === "views" && (
                    <>
                      <p>{formatDate(user.last_viewed_at)}</p>
                      {user.view_count && user.view_count > 1 && (
                        <p className="text-xs">{user.view_count}回</p>
                      )}
                    </>
                  )}
                </div>
              </Link>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
