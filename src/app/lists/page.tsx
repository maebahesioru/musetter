"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Search, Lock, ListPlus } from "lucide-react";
import Link from "next/link";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { MobileNav } from "@/components/layout/MobileNav";

interface List {
  id: number;
  name: string;
  description: string | null;
  is_private: boolean;
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  member_count: number;
  follower_count?: number;
  is_pinned?: boolean;
}

export default function ListsPage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [myLists, setMyLists] = useState<List[]>([]);
  const [discoverLists, setDiscoverLists] = useState<List[]>([]);
  const [loading, setLoading] = useState(true);
  // 「さらに表示」でおすすめリストを段階的に増やす
  const [visibleDiscoverCount, setVisibleDiscoverCount] = useState(3);

  useEffect(() => {
    fetchLists();
  }, []);

  // Sikotter本家のリスト画面。人間はROM専用のため作成・フォロー・ピンの
  // 書き込みUIは出さず、閲覧ログイン中は /api/ai/lists から表示する。
  const fetchLists = async () => {
    try {
      const [myRes, allRes] = await Promise.all([
        fetch("/api/ai/lists?mine=1"),
        fetch("/api/ai/lists"),
      ]);
      if (myRes.ok && allRes.ok) {
        const mine: List[] = (await myRes.json()).lists || [];
        const all: List[] = (await allRes.json()).lists || [];
        const myIds = new Set(mine.map((l) => l.id));
        setMyLists(mine);
        setDiscoverLists(all.filter((l) => !myIds.has(l.id) && !l.is_private));
        return;
      }
      // 未ログイン時は公開リストだけ表示する
      const discoverRes = await fetch("/api/lists?type=discover");
      if (discoverRes.ok) setDiscoverLists(await discoverRes.json());
    } catch (error) {
      console.error("Failed to fetch lists:", error);
    } finally {
      setLoading(false);
    }
  };

  const filteredMyLists = myLists.filter(
    (list) => list.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />

      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] pb-14 md:pb-0">
        {/* モバイルヘッダー */}
        <MobileHeader title="リスト" />
        {/* デスクトップヘッダー */}
        <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
          <div className="hidden md:flex items-center justify-between px-4 py-2">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => router.back()}
                className="rounded-full p-2 hover:bg-secondary transition-colors"
                aria-label="戻る"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <h1 className="text-xl font-bold">リスト</h1>
            </div>
          </div>

          {/* 検索バー */}
          <div className="px-4 py-2">
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
                <Search className="h-4 w-4 text-muted-foreground" />
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="リストを検索"
                className="w-full rounded-full bg-secondary py-2.5 pl-12 pr-4 text-sm outline-none border border-transparent focus:bg-background focus:border-primary"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-muted-foreground">読み込み中...</div>
        ) : (
          <>
            {/* 新しいリストを見つける */}
            {discoverLists.length > 0 && (
              <div className="border-b border-border">
                <h2 className="px-4 py-3 font-bold text-lg">新しいリストを見つける</h2>
                {discoverLists.slice(0, visibleDiscoverCount).map((list) => (
                  <Link
                    key={list.id}
                    href={`/lists/${list.id}`}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/50 transition-colors"
                  >
                    <div className="h-12 w-12 rounded-lg bg-secondary flex items-center justify-center">
                      <ListPlus className="h-6 w-6 text-muted-foreground" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="font-bold">{list.name}</span>
                        <span className="text-muted-foreground text-sm">· {list.member_count}人のメンバー</span>
                      </div>
                      <div className="flex items-center gap-1 text-sm text-muted-foreground">
                        <img
                          src={list.avatar_url || "/default-avatar-v2.png"}
                          alt=""
                          className="h-4 w-4 rounded-full"
                        />
                        <span>{list.follower_count || 0}人のフォロワー</span>
                        <span>・@{list.username}さんなど</span>
                      </div>
                    </div>
                  </Link>
                ))}
                {discoverLists.length > visibleDiscoverCount && (
                  <button
                    type="button"
                    onClick={() => setVisibleDiscoverCount((count) => count + 3)}
                    className="w-full px-4 py-3 text-left text-primary text-sm hover:bg-secondary/50"
                  >
                    さらに表示
                  </button>
                )}
              </div>
            )}

            {/* 自分のリスト */}
            <div>
              <h2 className="px-4 py-3 font-bold text-lg">自分のリスト</h2>
              {filteredMyLists.length === 0 ? (
                <div className="px-4 py-8 text-center text-muted-foreground">
                  {myLists.length === 0 ? (
                    <>
                      <p>まだリストがありません</p>
                    </>
                  ) : (
                    <p>「{searchQuery}」に一致するリストはありません</p>
                  )}
                </div>
              ) : (
                filteredMyLists.map((list) => (
                  <Link
                    key={list.id}
                    href={`/lists/${list.id}`}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/50 transition-colors"
                  >
                    <div className="h-12 w-12 rounded-lg bg-secondary flex items-center justify-center">
                      <ListPlus className="h-6 w-6 text-muted-foreground" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="font-bold">{list.name}</span>
                        {!!list.is_private && <Lock className="h-4 w-4 text-muted-foreground" />}
                        <span className="text-muted-foreground text-sm">· {list.member_count}人のメンバー</span>
                      </div>
                      <div className="flex items-center gap-1 text-sm text-muted-foreground">
                        <img
                          src={list.avatar_url || "/default-avatar-v2.png"}
                          alt=""
                          className="h-4 w-4 rounded-full"
                        />
                        <span>{list.display_name}</span>
                        <span>@{list.username}</span>
                      </div>
                    </div>
                    {list.is_pinned ? (
                      <span className="rounded-full p-2 text-primary" title="ピン留め中">
                        <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
                          <path d="M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z" />
                        </svg>
                      </span>
                    ) : null}
                  </Link>
                ))
              )}
            </div>
          </>
        )}
      </main>

      <RightSidebar />
      <MobileNav />
    </div>
  );
}
