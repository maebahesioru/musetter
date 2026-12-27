"use client";

import { Folder, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Back, Spinner } from "@/components/base";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { card } from "@/components/PostCard";
import { FeedSkeleton, PAD, Shell, STICKY, WIDE } from "@/components/Shell";
import { json } from "@/lib/apiAuth";
import type { Post } from "@/lib/contentTypes";
import { useReachEnd } from "@/lib/useReachEnd";

type Item = Post & { type: "post" | "comment"; post_id?: number };
const plain = (p: Item): Post => ({
  ...p,
  ...Object.fromEntries(
    Object.keys(p)
      .filter((k) => /color|frame|title|_card|until|pinned|user_id/.test(k))
      .map((k) => [k, undefined]),
  ),
});

export default function BookmarksPage() {
  const router = useRouter(),
    [items, setItems] = useState<Item[]>([]),
    [folders, setFolders] = useState<{ id: number; name: string; count?: number }[]>([]),
    [folder, setFolder] = useState<number | null>(null),
    [loading, setLoading] = useState(true),
    [more, setMore] = useState(false),
    [rest, setRest] = useState(true),
    [page, setPage] = useState(1),
    [query, setQuery] = useState(""),
    latest = useRef(0),
    load = async (n: number) => {
      const first = n === 1,
        run = first ? ++latest.current : latest.current;
      setPage(n);
      (first ? setLoading : setMore)(true);
      let res, data: { posts: Post[]; comment_bookmarks: Post[] } | undefined;
      try {
        res = await fetch(
          `/api/ai/bookmarks?limit=20&offset=${(n - 1) * 20}${folder ? "&folder_id=" + folder : ""}`,
        );
        if (res.ok) data = await json(res);
      } catch (error) {
        console.error("Failed to fetch bookmarks:", error);
      }
      if (run !== latest.current) return;
      if (res?.status === 401) return router.push("/login");
      if (!data && !first) {
        await new Promise((r) => setTimeout(r, 3000));
        if (run !== latest.current) return;
        setPage(n - 1);
        return setMore(false);
      }
      const { posts, comment_bookmarks: comments } = data ?? { posts: [], comment_bookmarks: [] },
        list: Item[] = [
          ...posts.map((p) => ({ ...p, type: "post" as const })),
          ...(first && !folder
            ? comments.map((c) => ({ ...c, type: "comment" as const, comments_count: 0 }))
            : []),
        ];
      setItems((all) => (first ? list : [...all, ...list]));
      setRest(posts.length === 20);
      setLoading(false);
      setMore(false);
    },
    chip = (id: number | null, group = "") => ({
      type: "button" as const,
      onClick: () => setFolder(id),
      className: `flex items-center gap-2 px-3 py-1.5 rounded-full text-sm whitespace-nowrap ${group}${folder === id ? "bg-primary text-white" : "bg-secondary hover:bg-secondary/80"}`,
    });
  useEffect(() => {
    fetch("/api/ai/bookmarks/folders")
      .then(async (r) => {
        if (r.ok) setFolders((await json<{ folders: typeof folders }>(r)).folders);
      })
      .catch((error: unknown) => console.error("Failed to fetch folders:", error));
  }, []);
  const restart = useEffectEvent(() => load(1));
  useEffect(() => {
    void restart();
  }, [folder]);
  const end = useReachEnd(() => {
    if (!rest || more || loading) return;
    void load(page + 1);
  });
  return (
    <Shell nav main={WIDE + PAD}>
      <MobileHeader title="ブックマーク" />
      <div className={STICKY.replace("top-0", "top-0 md:top-0")}>
        <div className="hidden md:flex items-center gap-6 px-4 py-3">
          <Back c="rounded-full p-2.5 hover:bg-secondary transition-colors" />
          <h1 className="text-xl font-bold">すべてのブックマーク</h1>
        </div>
      </div>
      <div className="px-4 py-3 border-b border-border">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
          <input
            type="text"
            placeholder="ブックマークを検索"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-secondary rounded-full py-3 pl-12 pr-4 text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:bg-background"
          />
        </div>
      </div>
      {folders.length > 0 && (
        <div className="px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            <button {...chip(null)}>すべて</button>
            {folders.map((f) => (
              <button key={f.id} {...chip(f.id, "group ")}>
                <Folder className="h-4 w-4" />
                {f.name}
                <span className="text-xs opacity-70">({f.count || 0})</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {loading ? (
        <FeedSkeleton />
      ) : !items.length ? (
        <div className="flex flex-col items-center justify-center py-20 px-8 text-center">
          <h2 className="text-3xl font-bold text-foreground mb-2">
            ポストをブックマークに追加して保存する
          </h2>
          <p className="text-muted-foreground mb-6 max-w-sm">
            後で表示できるようにポストを保存する場合は、ブックマークに追加してください。
          </p>
        </div>
      ) : (
        <div>
          {items
            .filter((p) => p.content.toLowerCase().includes(query.toLowerCase()))
            .map((p) => (
              <div key={`${p.type}-${p.id}`}>
                {p.type === "comment" && (
                  <div className="px-4 pt-2 text-sm text-muted-foreground">
                    返信をブックマークしました
                  </div>
                )}
                {card({ ...plain(p), id: p.post_id ?? p.id })}
              </div>
            ))}
          <div ref={end} className="h-10">
            {more && (
              <div className="flex justify-center py-4">
                <Spinner />
              </div>
            )}
          </div>
        </div>
      )}
    </Shell>
  );
}
