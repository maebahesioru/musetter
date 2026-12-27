"use client";

import { ListPlus, Lock, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import type { GET as ListsRoute } from "@/app/api/lists/route";
import { Avatar, Back, NOTE } from "@/components/base";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { NARROW, PAD, Shell, STICKY } from "@/components/Shell";
import { getJson, json } from "@/lib/apiAuth";
import type { Author } from "@/lib/contentTypes";

type List = Author & {
  id: number;
  name: string;
  is_private: boolean;
  member_count: number;
  follower_count?: number;
  is_pinned?: boolean;
};
const HEAD = "px-4 py-3 font-bold text-lg";
const row = (l: List, mine: boolean) => (
  <Link
    key={l.id}
    href={"/lists/" + l.id}
    className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/50 transition-colors"
  >
    <div className="h-12 w-12 rounded-lg bg-secondary flex items-center justify-center">
      <ListPlus className="h-6 w-6 text-muted-foreground" />
    </div>
    <div className="flex-1 min-w-0">
      <div className="flex items-center gap-1">
        <span className="font-bold">{l.name}</span>
        {mine && l.is_private && <Lock className="h-4 w-4 text-muted-foreground" />}
        <span className="text-muted-foreground text-sm">· {l.member_count}人のメンバー</span>
      </div>
      <div className="flex items-center gap-1 text-sm text-muted-foreground">
        <Avatar src={l.avatar_url} c="h-4 w-4 rounded-full" />
        <span>{mine ? l.display_name : `${l.follower_count || 0}人のフォロワー`}</span>
        <span>{mine ? "@" + l.username : `・@${l.username}さんなど`}</span>
      </div>
    </div>
    {mine && !!l.is_pinned && (
      <span className="rounded-full p-2 text-primary" title="ピン留め中">
        <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
          <path d="M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z" />
        </svg>
      </span>
    )}
  </Link>
);

export default function ListsPage() {
  const [query, setQuery] = useState(""),
    [mine, setMine] = useState<List[]>([]),
    [others, setOthers] = useState<List[]>([]),
    [loading, setLoading] = useState(true),
    [shown, setShown] = useState(3),
    hits = mine.filter((l) => l.name.toLowerCase().includes(query.toLowerCase()));
  useEffect(() => {
    void (async () => {
      try {
        const [a, b] = await Promise.all([fetch("/api/ai/lists?mine=1"), fetch("/api/ai/lists")]);
        if (a.ok && b.ok) {
          const own: List[] = (await json<{ lists: List[] }>(a)).lists,
            all: List[] = (await json<{ lists: List[] }>(b)).lists;
          setMine(own);
          setOthers(all.filter((l) => !l.is_private && !own.some((m) => m.id === l.id)));
        } else setOthers((await getJson<typeof ListsRoute>("/api/lists?type=discover")) ?? []);
      } catch (error) {
        console.error("Failed to fetch lists:", error);
      } finally {
        setLoading(false);
      }
    })();
  }, []);
  return (
    <Shell nav main={NARROW + PAD}>
      <MobileHeader title="リスト" />
      <div className={STICKY}>
        <div className="hidden md:flex items-center justify-between px-4 py-2">
          <div className="flex items-center gap-4">
            <Back />
            <h1 className="text-xl font-bold">リスト</h1>
          </div>
        </div>
        <div className="px-4 py-2">
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
              <Search className="h-4 w-4 text-muted-foreground" />
            </div>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="リストを検索"
              className="w-full rounded-full bg-secondary py-2.5 pl-12 pr-4 text-sm outline-none border border-transparent focus:bg-background focus:border-primary"
            />
          </div>
        </div>
      </div>
      {loading ? (
        <div className={NOTE}>読み込み中...</div>
      ) : (
        <>
          {others.length > 0 && (
            <div className="border-b border-border">
              <h2 className={HEAD}>新しいリストを見つける</h2>
              {others.slice(0, shown).map((l) => row(l, false))}
              {others.length > shown && (
                <button
                  type="button"
                  onClick={() => setShown(shown + 3)}
                  className="w-full px-4 py-3 text-left text-primary text-sm hover:bg-secondary/50"
                >
                  さらに表示
                </button>
              )}
            </div>
          )}
          <div>
            <h2 className={HEAD}>自分のリスト</h2>
            {hits.length ? (
              hits.map((l) => row(l, true))
            ) : (
              <div className="px-4 py-8 text-center text-muted-foreground">
                <p>
                  {mine.length
                    ? `「${query}」に一致するリストはありません`
                    : "まだリストがありません"}
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </Shell>
  );
}
