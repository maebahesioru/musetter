"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Search, Plus, Lock, ListPlus } from "lucide-react";
import Link from "next/link";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { authHeaders } from "@/lib/apiAuth";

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
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [newListDescription, setNewListDescription] = useState("");
  const [newListPrivate, setNewListPrivate] = useState(false);
  // 「さらに表示」でおすすめリストを段階的に増やす
  const [visibleDiscoverCount, setVisibleDiscoverCount] = useState(3);

  useEffect(() => {
    fetchLists();
  }, []);

  const fetchLists = async () => {
    const userId = localStorage.getItem("userId");
    try {
      if (userId) {
        const myRes = await fetch(`/api/lists?userId=${userId}&type=own`, { headers: authHeaders() });
        if (myRes.ok) {
          const data = await myRes.json();
          setMyLists(data);
        }
      }
      const discoverRes = await fetch(`/api/lists?type=discover${userId ? `&userId=${userId}` : ''}`, { headers: authHeaders() });
      if (discoverRes.ok) {
        const data = await discoverRes.json();
        setDiscoverLists(data);
      }
    } catch (error) {
      console.error("Failed to fetch lists:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateList = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) {
      setShowCreateModal(false);
      router.replace("/?modal=login");
      return;
    }
    if (!newListName.trim()) return;

    try {
      const res = await fetch("/api/lists", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          userId: parseInt(userId),
          name: newListName.trim(),
          description: newListDescription.trim() || null,
          isPrivate: newListPrivate,
        }),
      });

      if (res.ok) {
        setShowCreateModal(false);
        setNewListName("");
        setNewListDescription("");
        setNewListPrivate(false);
        fetchLists();
      } else {
        const d = await res.json().catch(() => ({}));
        alert(d.error || "リストの作成に失敗しました");
      }
    } catch (error) {
      console.error("Failed to create list:", error);
      alert("リストの作成に失敗しました");
    }
  };

  const filteredMyLists = myLists.filter(
    (list) => list.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />

      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px]">
        {/* モバイルヘッダー */}
        <MobileHeader title="リスト">
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="rounded-full p-1 hover:bg-secondary transition-colors"
            aria-label="新しいリストを作成"
          >
            <ListPlus className="h-5 w-5" />
          </button>
        </MobileHeader>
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
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="rounded-full p-2 hover:bg-secondary transition-colors"
                aria-label="新しいリストを作成"
              >
                <ListPlus className="h-5 w-5" />
              </button>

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
                          src={list.avatar_url || "/default-avatar.png"}
                          alt=""
                          className="h-4 w-4 rounded-full"
                        />
                        <span>{list.follower_count || 0}人のフォロワー</span>
                        <span>・@{list.username}さんなど</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="rounded-full border border-border p-2 hover:bg-secondary/50"
                      onClick={async (e) => {
                        e.preventDefault();
                        const userId = localStorage.getItem("userId");
                        if (!userId) {
                          alert("ログインしてください");
                          return;
                        }
                        try {
                          const res = await fetch(`/api/lists/${list.id}/follow`, {
                            method: "POST",
                            headers: authHeaders({ "Content-Type": "application/json" }),
                            body: JSON.stringify({ userId: parseInt(userId) }),
                          });
                          if (res.ok) {
                            setDiscoverLists(prev => prev.filter(l => l.id !== list.id));
                          } else {
                            const d = await res.json().catch(() => ({}));
                            alert(d.error || "リストのフォローに失敗しました");
                          }
                        } catch (err) {
                          console.error("Follow list error:", err);
                          alert("リストのフォローに失敗しました");
                        }
                      }}
                      aria-label="リストをフォロー"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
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
                      <button
                        type="button"
                        onClick={() => setShowCreateModal(true)}
                        className="mt-4 rounded-full bg-primary px-6 py-2 text-white font-bold hover:bg-primary/90"
                      >
                        リストを作成
                      </button>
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
                        {list.is_private && <Lock className="h-4 w-4 text-muted-foreground" />}
                        <span className="text-muted-foreground text-sm">· {list.member_count}人のメンバー</span>
                      </div>
                      <div className="flex items-center gap-1 text-sm text-muted-foreground">
                        <img
                          src={list.avatar_url || "/default-avatar.png"}
                          alt=""
                          className="h-4 w-4 rounded-full"
                        />
                        <span>{list.display_name}</span>
                        <span>@{list.username}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`rounded-full p-2 hover:bg-secondary/50 ${list.is_pinned ? "text-primary" : "text-muted-foreground"}`}
                      onClick={async (e) => {
                        e.preventDefault();
                        const userId = localStorage.getItem("userId");
                        if (!userId) {
                          router.replace("/?modal=login");
                          return;
                        }
                        const nextPinned = !list.is_pinned;
                        try {
                          const res = await fetch(`/api/lists/${list.id}/pin`, {
                            method: nextPinned ? "POST" : "DELETE",
                            headers: authHeaders({ "Content-Type": "application/json" }),
                            body: JSON.stringify({ userId: parseInt(userId) }),
                          });
                          if (res.ok) {
                            setMyLists((prev) => prev.map((l) => (l.id === list.id ? { ...l, is_pinned: nextPinned } : l)));
                            alert(nextPinned ? "リストをピン留めしました" : "ピン留めを解除しました");
                          } else {
                            const data = await res.json();
                            alert(data.error || (nextPinned ? "ピン留めに失敗しました" : "ピン留めの解除に失敗しました"));
                          }
                        } catch {
                          alert(nextPinned ? "ピン留めに失敗しました" : "ピン留めの解除に失敗しました");
                        }
                      }}
                      aria-label={list.is_pinned ? "リストのピン留めを解除" : "リストをピン留め"}
                      title={list.is_pinned ? "ピン留めを解除" : "ピン留め"}
                    >
                      <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
                        <path d="M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z" />
                      </svg>
                    </button>
                  </Link>
                ))
              )}
            </div>
          </>
        )}
      </main>

      <RightSidebar />

      {/* リスト作成モーダル */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-background rounded-2xl w-full max-w-md mx-4 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="text-muted-foreground hover:text-foreground"
                  aria-label="閉じる"
                >
                  ✕
                </button>
                <h2 className="font-bold text-lg">新しいリストを作成</h2>
              </div>
              <button
                type="button"
                onClick={handleCreateList}
                disabled={!newListName.trim()}
                className="rounded-full bg-foreground px-4 py-1.5 text-sm font-bold text-white hover:bg-foreground/90 disabled:opacity-50"
              >
                作成
              </button>
            </div>
            <div className="p-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">
                  名前
                </label>
                <input
                  type="text"
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  maxLength={25}
                  placeholder="リスト名"
                  className="w-full rounded-lg border border-border px-3 py-2 outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">
                  説明（任意）
                </label>
                <textarea
                  value={newListDescription}
                  onChange={(e) => setNewListDescription(e.target.value)}
                  maxLength={100}
                  placeholder="リストの説明"
                  rows={3}
                  className="w-full rounded-lg border border-border px-3 py-2 outline-none focus:border-primary resize-none"
                />
              </div>
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newListPrivate}
                  onChange={(e) => setNewListPrivate(e.target.checked)}
                  className="h-5 w-5 rounded"
                />
                <div>
                  <span className="font-medium">非公開にする</span>
                  <p className="text-sm text-muted-foreground">
                    非公開リストは自分だけが見ることができます。
                  </p>
                </div>
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
