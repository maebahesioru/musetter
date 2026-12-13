"use client";

import { useState, useEffect } from "react";
import { ArrowLeft, ShieldOff } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { parseDbDate } from "@/lib/utils/date";

interface BlockedByUser {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  blocked_at: string;
}

export default function BlockedByPage() {
  const router = useRouter();
  const [users, setUsers] = useState<BlockedByUser[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchBlockedByUsers = async () => {
      try {
        const res = await fetch("/api/users/blocked-by");
        if (res.ok) {
          setUsers(await res.json());
        }
      } catch (error) {
        console.error("Failed to fetch blocked-by users:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchBlockedByUsers();
  }, []);

  const formatDate = (dateStr: string) => {
    const date = parseDbDate(dateStr);
    return date.toLocaleDateString("ja-JP", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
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
          <h2 className="text-xl font-bold">ブロックされているアカウント</h2>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-muted-foreground">読み込み中...</div>
      ) : users.length === 0 ? (
        <div className="p-8 text-center text-muted-foreground">
          <ShieldOff className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p className="text-lg font-bold mb-2">ブロックされていません</p>
          <p className="text-sm">あなたをブロックしているアカウントはありません。</p>
        </div>
      ) : (
        <>
          <div className="px-4 py-3 bg-secondary/30 border-b border-border">
            <p className="text-sm text-muted-foreground">
              {users.length}人のユーザーにブロックされています
            </p>
          </div>
          {users.map((user) => (
            <div
              key={user.id}
              className="flex items-center gap-3 px-4 py-3 border-b border-border"
            >
              <div className="relative">
                <img
                  src={user.avatar_url || "/default-avatar.png"}
                  alt=""
                  className="h-10 w-10 rounded-full object-cover grayscale opacity-70"
                />
                <ShieldOff className="absolute -bottom-1 -right-1 h-4 w-4 text-destructive" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="font-bold text-muted-foreground">{user.display_name}</span>
                <p className="text-muted-foreground text-sm">@{user.username}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {formatDate(user.blocked_at)} にブロックされました
                </p>
              </div>
            </div>
          ))}
        </>
      )}

      <div className="p-4 text-sm text-muted-foreground bg-secondary/20">
        <p>ブロックされているユーザーのプロフィールや投稿を見ることはできません。</p>
      </div>
    </div>
  );
}
