"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Search } from "lucide-react";
import Link from "next/link";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { authHeaders } from "@/lib/apiAuth";

interface User {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  isFollowing?: boolean;
  isMutual?: boolean;
}

export default function FollowersPage({ username }: { username: string }) {
  const router = useRouter();
  const [followers, setFollowers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const filteredFollowers = useMemo(() => {
    if (!searchQuery.trim()) return followers;
    const query = searchQuery.toLowerCase();
    return followers.filter(
      (u) =>
        u.username.toLowerCase().includes(query) ||
        u.display_name.toLowerCase().includes(query)
    );
  }, [followers, searchQuery]);

  useEffect(() => {
    fetchFollowers();
  }, [username]);

  const fetchFollowers = async () => {
    try {
      const currentUserId = localStorage.getItem("userId");
      const userRes = await fetch(`/api/users?username=${encodeURIComponent(username)}`);
      if (!userRes.ok) {
        setLoading(false);
        return;
      }
      const user = await userRes.json();

      setDisplayName(user.display_name);
      const url = currentUserId
        ? `/api/users/${user.id}/followers?currentUserId=${currentUserId}`
        : `/api/users/${user.id}/followers`;
      const res = await fetch(url, { headers: authHeaders() });
      if (res.ok) {
        setFollowers(await res.json());
      }
    } catch (error) {
      console.error("Failed to fetch followers:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleFollow = async (targetUserId: number, isFollowing: boolean) => {
    const currentUserId = localStorage.getItem("userId");
    if (!currentUserId) return;

    try {
      const res = await fetch(`/api/users/${targetUserId}/follow`, {
        method: isFollowing ? "DELETE" : "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
      });

      if (res.ok) {
        setFollowers((prev) =>
          prev.map((u) =>
            u.id === targetUserId ? { ...u, isFollowing: !isFollowing } : u
          )
        );
      }
    } catch (error) {
      console.error("Follow error:", error);
    }
  };

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />

      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] overflow-hidden">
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
            <div>
              <h1 className="text-xl font-bold">{displayName}</h1>
              <p className="text-sm text-muted-foreground">@{username}</p>
            </div>
          </div>

          <div className="flex border-b border-border">
            <Link
              href={`/${username}/followers`}
              className="flex-1 py-4 text-center font-bold relative"
            >
              フォロワー
              <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-20 h-1 bg-primary rounded-full" />
            </Link>
            <Link
              href={`/${username}/following`}
              className="flex-1 py-4 text-center text-muted-foreground hover:bg-secondary/50"
            >
              フォロー中
            </Link>
          </div>

          {/* 検索バー */}
          <div className="px-4 py-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="フォロワーを検索"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-secondary rounded-full py-2 pl-10 pr-4 text-sm outline-none focus:bg-background focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-muted-foreground">読み込み中...</div>
        ) : followers.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">
            フォロワーがいません
          </div>
        ) : filteredFollowers.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">
            「{searchQuery}」に一致するフォロワーはいません
          </div>
        ) : (
          filteredFollowers.map((user) => (
            <div
              key={user.id}
              className="flex items-start gap-3 px-4 py-3 border-b border-border hover:bg-secondary/50"
            >
              <Link href={`/${user.username}`} className="min-w-0">
                <img
                  src={user.avatar_url || "/default-avatar-v3.png"}
                  alt=""
                  className="h-10 w-10 rounded-full object-cover"
                />
              </Link>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <Link href={`/${user.username}`} className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold hover:underline truncate">{user.display_name}</span>
                      {user.isMutual && (
                        <span className="text-xs bg-secondary text-muted-foreground px-1.5 py-0.5 rounded">
                          相互
                        </span>
                      )}
                    </div>
                    <p className="text-muted-foreground text-sm">@{user.username}</p>
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleFollow(user.id, user.isFollowing || false)}
                    className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${
                      user.isFollowing
                        ? "border border-border hover:border-red-500 hover:text-red-500"
                        : "bg-foreground text-background hover:bg-foreground/90"
                    }`}
                  >
                    {user.isFollowing ? "フォロー中" : "フォロー"}
                  </button>
                </div>
                {user.bio && (
                  <p className="text-sm mt-1 line-clamp-2">{user.bio}</p>
                )}
              </div>
            </div>
          ))
        )}
      </main>

      <RightSidebar />
    </div>
  );
}
