"use client";

import { useState, useEffect } from "react";
import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authHeaders } from "@/lib/apiAuth";

interface BlockedUser {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

export default function BlockedUsersPage() {
  const router = useRouter();
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchBlockedUsers = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/users/blocked?userId=${userId}`);
        if (res.ok) {
          setBlockedUsers(await res.json());
        }
      } catch (error) {
        console.error("Failed to fetch blocked users:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchBlockedUsers();
  }, []);

  const handleUnblock = async (targetUserId: number) => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try {
      const res = await fetch(`/api/users/${targetUserId}/block`, {
        method: "DELETE",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ userId: parseInt(userId) }),
      });
      if (res.ok) {
        setBlockedUsers((prev) => prev.filter((u) => u.id !== targetUserId));
      } else {
        const d = await res.json().catch(() => ({}));
        alert(d.error || "ブロックの解除に失敗しました");
      }
    } catch (error) {
      console.error("Failed to unblock user:", error);
      alert("ブロックの解除に失敗しました");
    }
  };

  return (
    <div className="flex-1 border-r border-border max-w-[550px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-6 px-4 py-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="rounded-full p-2 hover:bg-secondary transition-colors"
            aria-label="戻る"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h2 className="text-xl font-bold">ブロックしたアカウント</h2>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-muted-foreground">読み込み中...</div>
      ) : blockedUsers.length === 0 ? (
        <div className="p-8 text-center text-muted-foreground">
          <p className="text-lg font-bold mb-2">ブロックしたアカウントはありません</p>
          <p className="text-sm">ブロックしたアカウントはここに表示されます。</p>
        </div>
      ) : (
        blockedUsers.map((user) => (
          <div
            key={user.id}
            className="flex items-center gap-3 px-4 py-3 border-b border-border"
          >
            <Link href={`/${user.username}`}>
              <img
                src={user.avatar_url || "/default-avatar.png"}
                alt=""
                className="h-10 w-10 rounded-full object-cover"
              />
            </Link>
            <div className="flex-1 min-w-0">
              <Link href={`/${user.username}`}>
                <span className="font-bold hover:underline">{user.display_name}</span>
                <p className="text-muted-foreground text-sm">@{user.username}</p>
              </Link>
            </div>
            <button
              type="button"
              onClick={() => handleUnblock(user.id)}
              className="rounded-full px-4 py-1.5 text-sm font-bold border border-border hover:bg-secondary/50"
            >
              ブロック解除
            </button>
          </div>
        ))
      )}
    </div>
  );
}
