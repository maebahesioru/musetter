"use client";

import { Check, Settings2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { GET as PostsQuotesRoute } from "@/app/api/posts/[id]/quotes/route";
import type { GET as PostsRetweetUsersRoute } from "@/app/api/posts/[id]/retweet/users/route";
import { Avatar, Back, NOTE, useOutside } from "@/components/base";
import { card } from "@/components/PostCard";
import { Shell, STICKY } from "@/components/Shell";
import { getJson } from "@/lib/apiAuth";
import type { Author, Post } from "@/lib/contentTypes";

type User = Author & { id: number; bio: string | null };

export default function QuotesPage({ id }: { id: string }) {
  const router = useRouter(),
    [tab, setTab] = useState("引用"),
    [quotes, setQuotes] = useState<Post[]>([]),
    [users, setUsers] = useState<User[]>([]),
    [loading, setLoading] = useState(true),
    [menu, setMenu] = useState(false),
    [sort, setSort] = useState("relevant"),
    ref = useOutside(menu, setMenu),
    quoted = tab === "引用";
  useEffect(() => {
    let live = true;
    void (async () => {
      setLoading(true);
      let found: Post[] | null = null,
        reposters: User[] | null = null;
      try {
        const { userId } = localStorage,
          api = "/api/posts/" + id;
        if (quoted)
          found = await getJson<typeof PostsQuotesRoute>(
            `${api}/quotes?${userId ? `userId=${userId}&` : ""}sort=${sort}`,
          );
        else
          reposters = await getJson<typeof PostsRetweetUsersRoute>(
            `${api}/retweet/users?sort=${sort}`,
          );
      } catch (error) {
        console.error("Failed to fetch data:", error);
      }
      if (!live) return;
      if (quoted) setQuotes(found ?? []);
      else setUsers(reposters ?? []);
      setLoading(false);
    })();
    return () => {
      live = false;
    };
  }, [id, quoted, sort]);
  return (
    <Shell>
      <div className={STICKY}>
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-6">
            <Back />
            <h1 className="text-xl font-bold">ポストのエンゲージメント</h1>
          </div>
          <div className="relative" ref={ref}>
            <button
              type="button"
              onClick={() => setMenu(!menu)}
              className="rounded-full p-2 hover:bg-secondary transition-colors"
              aria-label="設定"
            >
              <Settings2 className="h-5 w-5" />
            </button>
            {menu && (
              <div className="absolute right-0 top-full mt-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap min-w-[280px] max-w-[calc(100vw-2rem)] dropdown-menu">
                <div className="px-4 py-2 text-sm font-bold text-muted-foreground">
                  エンゲージメントを並べ替え
                </div>
                {(
                  [
                    ["relevant", "話題のポスト"],
                    ["latest", "最新"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setSort(k);
                      setMenu(false);
                    }}
                    className="flex items-center justify-between w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
                  >
                    <span>{label}</span>
                    {sort === k && <Check className="h-5 w-5 text-[#1d9bf0]" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="flex border-b border-border">
          {["引用", "リポスト"].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className="flex h-14 flex-1 items-center justify-center hover:bg-secondary/50 transition-colors"
            >
              <div className="relative flex h-full items-center">
                <span
                  className={
                    "font-bold " + (tab === k ? "text-foreground" : "text-muted-foreground")
                  }
                >
                  {k}
                </span>
                {tab === k && (
                  <div className="absolute bottom-0 h-1 w-full rounded-full bg-[#1d9bf0]" />
                )}
              </div>
            </button>
          ))}
        </div>
      </div>
      <div>
        {loading ? (
          <div className={NOTE}>読み込み中...</div>
        ) : !(quoted ? quotes : users).length ? (
          <div className="p-8">
            <h2 className="text-2xl font-bold text-foreground mb-2">まだ{tab}されていません</h2>
            <p className="text-muted-foreground">
              このポストを{tab}したすべてのユーザーのリストがここに表示されます。
            </p>
          </div>
        ) : quoted ? (
          quotes.map((p) => card(p))
        ) : (
          users.map((u) => (
            <div
              key={u.id}
              className="flex items-start gap-3 px-4 py-3 border-b border-border hover:bg-secondary/50 transition-colors cursor-pointer"
              onClick={() => router.push("/" + u.username)}
            >
              <Avatar src={u.avatar_url} alt={u.display_name} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1">
                  <span className="font-bold text-foreground truncate">{u.display_name}</span>
                </div>
                <p className="text-muted-foreground text-sm">@{u.username}</p>
                {u.bio && <p className="text-foreground text-sm mt-1 line-clamp-2">{u.bio}</p>}
              </div>
            </div>
          ))
        )}
      </div>
    </Shell>
  );
}
