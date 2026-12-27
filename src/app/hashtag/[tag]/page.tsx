"use client";

import { Bell, BellOff } from "lucide-react";
import { use, useEffect, useState } from "react";

import type { GET as HashtagsFollowRoute } from "@/app/api/hashtags/[tag]/follow/route";
import type { GET as SearchRoute } from "@/app/api/search/route";
import { Back, NOTE } from "@/components/base";
import { useToast } from "@/components/common/Toast";
import { card } from "@/components/PostCard";
import { NARROW, Shell, STICKY } from "@/components/Shell";
import { authHeaders, getJson, jsonHeaders, send } from "@/lib/apiAuth";
import type { Post } from "@/lib/contentTypes";
import { safeDecodeURIComponent } from "@/lib/utils/decode";

export default function HashtagPage({ params }: { params: Promise<{ tag: string }> }) {
  const tag = safeDecodeURIComponent(use(params).tag),
    toast = useToast(),
    [posts, setPosts] = useState<Post[]>([]),
    [loading, setLoading] = useState(true),
    [on, setOn] = useState(false),
    [busy, setBusy] = useState(false),
    api = `/api/hashtags/${encodeURIComponent(tag)}/follow`,
    Icon = on ? BellOff : Bell;
  useEffect(() => {
    void (async () => {
      try {
        const { userId } = localStorage,
          q = userId ? "userId=" + userId : "";
        setPosts(
          (
            await getJson<typeof SearchRoute>(
              `/api/search?q=${encodeURIComponent("#" + tag)}&type=latest${q && "&" + q}`,
              { headers: authHeaders() },
            )
          )?.posts ?? [],
        );
        if (q) setOn(!!(await getJson<typeof HashtagsFollowRoute>(`${api}?${q}`))?.isFollowing);
      } catch (error) {
        console.error("Failed to fetch data:", error);
      } finally {
        setLoading(false);
      }
    })();
  }, [tag, api]);
  return (
    <Shell main={NARROW}>
      <div className={STICKY}>
        <div className="flex items-center gap-6 px-4 py-3">
          <Back />
          <div className="flex-1">
            <h1 className="text-xl font-bold">#{tag}</h1>
            <p className="text-sm text-muted-foreground">{posts.length}件のポスト</p>
          </div>
          <button
            type="button"
            onClick={async () => {
              const { userId } = localStorage,
                failed = () => toast("処理に失敗しました");
              if (!userId) return toast("ログインしてください");
              setBusy(true);
              try {
                if (
                  !(
                    await send(
                      api,
                      { userId: parseInt(userId) },
                      on ? "DELETE" : "POST",
                      jsonHeaders(),
                    )
                  ).ok
                )
                  return failed();
                setOn(!on);
                toast(on ? "フォローを解除しました" : "フォローしました", true);
              } catch {
                failed();
              } finally {
                setBusy(false);
              }
            }}
            disabled={busy}
            className={`flex items-center gap-2 px-4 py-2 rounded-full font-bold transition-colors ${on ? "border border-border hover:border-red-500 hover:text-red-500 hover:bg-red-500/10" : "bg-foreground text-background hover:bg-foreground/90"} disabled:opacity-50`}
          >
            <Icon className="h-4 w-4" />
            <span className="hidden sm:inline">{on ? "フォロー中" : "フォロー"}</span>
          </button>
        </div>
      </div>
      {loading ? (
        <div className={NOTE}>読み込み中...</div>
      ) : posts.length ? (
        posts.map((p) => card(p))
      ) : (
        <div className={NOTE}>
          <p className="text-lg font-bold mb-2">#{tag}の投稿はありません</p>
          <p className="text-sm">このハッシュタグを使った最初の投稿をしてみましょう</p>
        </div>
      )}
    </Shell>
  );
}
