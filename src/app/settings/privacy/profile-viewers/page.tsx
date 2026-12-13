"use client";

import { useState, useEffect } from "react";
import { ArrowLeft, Eye, BadgeCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { parseDbDate } from "@/lib/utils/date";

interface ProfileViewer {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified: number;
  last_viewed_at: string;
  view_count: number;
}

export default function ProfileViewersPage() {
  const router = useRouter();
  const [viewers, setViewers] = useState<ProfileViewer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchViewers = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        setLoading(false);
        return;
      }
      try {
        const accessToken = localStorage.getItem("accessToken");
        const headers: Record<string, string> = {};
        if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
        
        const res = await fetch(`/api/users/${userId}/profile-views`, { headers });
        if (res.ok) {
          setViewers(await res.json());
        }
      } catch (error) {
        console.error("Failed to fetch profile viewers:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchViewers();
  }, []);

  const formatDate = (dateStr: string) => {
    const date = parseDbDate(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days = Math.floor(hours / 24);

    if (hours < 1) return "1時間以内";
    if (hours < 24) return `${hours}時間前`;
    if (days < 7) return `${days}日前`;
    return date.toLocaleDateString("ja-JP", {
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
          <h2 className="text-xl font-bold">プロフィールの閲覧者</h2>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-muted-foreground">読み込み中...</div>
      ) : viewers.length === 0 ? (
        <div className="p-8 text-center text-muted-foreground">
          <Eye className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p className="text-lg font-bold mb-2">閲覧者はまだいません</p>
          <p className="text-sm">あなたのプロフィールを閲覧したユーザーがここに表示されます。</p>
        </div>
      ) : (
        <>
          <div className="px-4 py-3 bg-secondary/30 border-b border-border">
            <p className="text-sm text-muted-foreground">
              {viewers.length}人があなたのプロフィールを閲覧しました
            </p>
          </div>
          {viewers.map((viewer) => (
            <Link
              key={viewer.id}
              href={`/${viewer.username}`}
              className="flex items-center gap-3 px-4 py-3 border-b border-border hover:bg-secondary/30 transition-colors"
            >
              <img
                src={viewer.avatar_url || "/default-avatar.png"}
                alt=""
                className="h-10 w-10 rounded-full object-cover"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1">
                  <span className="font-bold truncate">{viewer.display_name}</span>
                  {viewer.is_verified === 1 && (
                    <BadgeCheck className="h-4 w-4 text-primary flex-shrink-0" />
                  )}
                </div>
                <p className="text-muted-foreground text-sm">@{viewer.username}</p>
              </div>
              <div className="text-right text-sm text-muted-foreground">
                <p>{formatDate(viewer.last_viewed_at)}</p>
                {viewer.view_count > 1 && (
                  <p className="text-xs">{viewer.view_count}回閲覧</p>
                )}
              </div>
            </Link>
          ))}
        </>
      )}

      <div className="p-4 text-sm text-muted-foreground bg-secondary/20">
        <p>過去の閲覧履歴が表示されます。同じユーザーからの閲覧は1時間に1回まで記録されます。</p>
      </div>
    </div>
  );
}
