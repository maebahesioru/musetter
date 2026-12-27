"use client";

import { Clock, MoreHorizontal, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { GET as SearchHistoryRoute } from "@/app/api/search/history/route";
import type { GET as SearchRoute } from "@/app/api/search/route";
import { Avatar, Back, NOTE, stop } from "@/components/base";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { card } from "@/components/PostCard";
import { NARROW, Shell, STICKY } from "@/components/Shell";
import { SMALL, Tabs } from "@/components/Tabs";
import { authHeaders, getJson, jsonHeaders, send, json } from "@/lib/apiAuth";
import type { Author, Post } from "@/lib/contentTypes";

type User = Author & { id: number; bio: string | null };
const HISTORY = "/api/search/history",
  save = (query?: string, method?: string) =>
    send(HISTORY, { userId: Number(localStorage.userId), query }, method, jsonHeaders());

export default function SearchContent({ q: query }: { q: string }) {
  const router = useRouter(),
    [input, setInput] = useState(query),
    [tab, setTab] = useState("top"),
    [users, setUsers] = useState<User[]>([]),
    [posts, setPosts] = useState<Post[]>([]),
    [loading, setLoading] = useState(false),
    [history, setHistory] = useState<string[]>([]),
    [open, setOpen] = useState(false),
    search = (q: string) => router.push("/search?q=" + encodeURIComponent(q)),
    loadHistory = async () => {
      if (!localStorage.userId) return;
      try {
        const list = await getJson<typeof SearchHistoryRoute>(
          `${HISTORY}?userId=${localStorage.userId}`,
          {
            headers: authHeaders(),
          },
        );
        if (list) setHistory(list.map((h) => h.query));
      } catch (e) {
        console.error("Failed to fetch search history:", e);
      }
    },
    forget = async (q?: string) => {
      if (!localStorage.userId) return;
      try {
        await save(q, "DELETE");
        setHistory((all) => (q ? all.filter((h) => h !== q) : []));
      } catch (e) {
        console.error("Failed to delete search history:", e);
      }
    };
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setInput(query);
    setLoading(!!query);
    if (!query) return;
    let live = true;
    void (async () => {
      let found;
      try {
        const { userId } = localStorage;
        found = await getJson<typeof SearchRoute>(
          `/api/search?q=${encodeURIComponent(query)}&type=${tab}${userId ? "&userId=" + userId : ""}`,
          { headers: authHeaders() },
        );
      } catch (error) {
        console.error("Search error:", error);
      }
      if (!live) return;
      setUsers(found?.users ?? []);
      setPosts(found?.posts ?? []);
      setLoading(false);
    })();
    void (async () => {
      if (!localStorage.userId) return;
      try {
        await save(query);
        void loadHistory();
      } catch (e) {
        console.error("Failed to save search history:", e);
      }
    })();
    return () => {
      live = false;
    };
  }, [query, tab]);
  useEffect(() => {
    void loadHistory();
  }, []);
  return (
    <Shell main={NARROW}>
      <MobileHeader title="検索" />
      <div className={STICKY}>
        <div className="flex items-center gap-3 px-4 py-2">
          <Back c="hidden md:block rounded-full p-2 hover:bg-secondary transition-colors" />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (input.trim()) search(input.trim());
            }}
            className="flex-1 relative"
          >
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
                <Search className="h-4 w-4 text-muted-foreground" />
              </div>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onFocus={() => setOpen(true)}
                onBlur={() => setTimeout(() => setOpen(false), 200)}
                placeholder="検索"
                className="w-full rounded-full bg-secondary py-2.5 pl-12 pr-4 text-sm outline-none border border-border focus:bg-background focus:border-primary"
              />
            </div>
            {open && !query && history.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-background border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2 border-b border-border">
                  <span className="text-sm font-bold">最近の検索</span>
                  <button
                    type="button"
                    onClick={() => forget()}
                    className="text-xs text-primary hover:underline"
                  >
                    すべて削除
                  </button>
                </div>
                {history.map((q) => (
                  <div
                    key={q}
                    className="flex items-center gap-3 px-4 py-2 hover:bg-secondary/50 cursor-pointer"
                    onClick={() => {
                      setInput(q);
                      search(q);
                    }}
                  >
                    <Clock className="h-4 w-4 text-muted-foreground" />
                    <span className="flex-1 text-sm">{q}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        stop(e);
                        void forget(q);
                      }}
                      className="text-muted-foreground hover:text-foreground p-1"
                      aria-label="削除"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </form>
          <Link
            href="/search/advanced"
            className="rounded-full p-2 hover:bg-secondary transition-colors"
            aria-label="高度な検索"
          >
            <MoreHorizontal className="h-5 w-5" />
          </Link>
        </div>
        <Tabs
          tabs={[
            ["top", "話題のポスト"],
            ["latest", "最新"],
            ["accounts", "アカウント"],
            ["media", "メディア"],
          ]}
          tab={tab}
          set={setTab}
          c={SMALL}
        />
      </div>
      <div>
        {loading ? (
          <div className={NOTE}>検索中...</div>
        ) : !query ? (
          <div className={NOTE}>検索キーワードを入力してください</div>
        ) : (
          <>
            {(tab === "top" || tab === "accounts") && users.length > 0 && (
              <div className="border-b border-border">
                <h2 className="px-4 py-3 font-bold text-lg">ユーザー</h2>
                {users.map((u) => (
                  <Link
                    key={u.id}
                    href={"/" + u.username}
                    className="flex items-start gap-3 px-4 py-3 hover:bg-secondary/50 transition-colors"
                  >
                    <Avatar src={u.avatar_url} alt={u.display_name} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-bold hover:underline">{u.display_name}</span>
                          <p className="text-muted-foreground text-sm">@{u.username}</p>
                        </div>
                        <button
                          type="button"
                          className="rounded-full bg-foreground px-4 py-1.5 text-sm font-bold text-background hover:bg-foreground/90 transition-colors"
                          onClick={async (e) => {
                            e.preventDefault();
                            const { userId } = localStorage,
                              failed = "フォローに失敗しました";
                            if (!userId) return alert("ログインしてください");
                            try {
                              const res = await send(
                                `/api/users/${u.id}/follow`,
                                { followerId: parseInt(userId) },
                                "POST",
                                jsonHeaders(),
                              );
                              if (res.ok) setUsers((all) => all.filter((x) => x.id !== u.id));
                              else
                                alert(
                                  (await json<{ error?: string }>(res).catch(() => null))?.error ||
                                    failed,
                                );
                            } catch (err) {
                              console.error("Follow error:", err);
                              alert(failed);
                            }
                          }}
                        >
                          フォロー
                        </button>
                      </div>
                      {u.bio && (
                        <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{u.bio}</p>
                      )}
                    </div>
                  </Link>
                ))}
                {tab === "top" && (
                  <button
                    type="button"
                    onClick={() => setTab("accounts")}
                    className="w-full px-4 py-3 text-left text-primary text-sm hover:bg-secondary/50"
                  >
                    すべて表示
                  </button>
                )}
              </div>
            )}
            {tab !== "accounts" ? (
              <div>
                {posts.length ? (
                  posts.map((p) => card({ ...p, user_id: undefined }))
                ) : (
                  <div className={NOTE}>「{query}」に一致する結果はありません</div>
                )}
              </div>
            ) : (
              !users.length && <div className={NOTE}>「{query}」に一致するユーザーはいません</div>
            )}
          </>
        )}
      </div>
    </Shell>
  );
}
