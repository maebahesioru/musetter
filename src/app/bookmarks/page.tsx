"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Search, FolderPlus, Folder, X } from "lucide-react";
import { PostCard } from "@/components/feed/PostCard";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { FeedSkeleton } from "@/components/common";
import { authHeaders } from "@/lib/apiAuth";
import { parseDbDate } from "@/lib/utils/date";

interface BookmarkedItem {
  id: number;
  content: string;
  image_url: string | null;
  image_alt?: string | null;
  likes_count: number;
  comments_count: number;
  views_count: number;
  retweets_count: number;
  created_at: string;
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  isLiked?: boolean;
  isRetweeted?: boolean;
  type: "post" | "comment";
  parent_post_id?: number;
  folder_id?: number;
}

interface BookmarkFolder {
  id: number;
  name: string;
  bookmark_count: number;
}

const ITEMS_PER_PAGE = 20;

export default function BookmarksPage() {
  const router = useRouter();
  const [bookmarks, setBookmarks] = useState<BookmarkedItem[]>([]);
  const [folders, setFolders] = useState<BookmarkFolder[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const observerRef = useRef<IntersectionObserver | null>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const fetchBookmarks = useCallback(async (pageNum: number, append = false, folderId: number | null = null) => {
    const userId = localStorage.getItem("userId");
    if (!userId) {
      router.push("/i/flow/login");
      return;
    }
    if (pageNum === 1) setLoading(true);
    else setLoadingMore(true);
    try {
      const folderQuery = folderId !== null ? `&folderId=${folderId}` : "";
      const res = await fetch(`/api/bookmarks?userId=${userId}&page=${pageNum}&limit=${ITEMS_PER_PAGE}${folderQuery}`, { headers: authHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (append) setBookmarks((prev) => [...prev, ...data]);
        else setBookmarks(data);
        setHasMore(data.length === ITEMS_PER_PAGE);
      }
    } catch (error) {
      console.error("Failed to fetch bookmarks:", error);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [router]);

  const fetchFolders = useCallback(async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try {
      const res = await fetch(`/api/bookmarks/folders?userId=${userId}`, { headers: authHeaders() });
      if (res.ok) setFolders(await res.json());
    } catch (error) {
      console.error("Failed to fetch folders:", error);
    }
  }, []);

  const handleCreateFolder = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId || !newFolderName.trim()) return;
    try {
      const res = await fetch("/api/bookmarks/folders", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ userId: parseInt(userId), name: newFolderName.trim() }),
      });
      if (res.ok) {
        const folder = await res.json();
        setFolders((prev) => [folder, ...prev]);
        setNewFolderName("");
        setShowCreateFolder(false);
      } else {
        const err = await res.json().catch(() => ({}));
        alert(err.error || "フォルダの作成に失敗しました");
      }
    } catch (error) {
      console.error("Failed to create folder:", error);
    }
  };

  const handleDeleteFolder = async (folderId: number) => {
    const userId = localStorage.getItem("userId");
    if (!userId || !confirm("このフォルダを削除しますか？")) return;
    try {
      const res = await fetch("/api/bookmarks/folders", {
        method: "DELETE",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ userId: parseInt(userId), folderId }),
      });
      if (res.ok) {
        setFolders((prev) => prev.filter((f) => f.id !== folderId));
        if (selectedFolder === folderId) setSelectedFolder(null);
      } else {
        const d = await res.json().catch(() => ({}));
        alert(d.error || "フォルダの削除に失敗しました");
      }
    } catch (error) {
      console.error("Failed to delete folder:", error);
      alert("フォルダの削除に失敗しました");
    }
  };

  useEffect(() => {
    fetchFolders();
  }, [fetchFolders]);

  useEffect(() => {
    setPage(1);
    fetchBookmarks(1, false, selectedFolder);
  }, [fetchBookmarks, selectedFolder]);

  useEffect(() => {
    if (observerRef.current) observerRef.current.disconnect();
    observerRef.current = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && hasMore && !loadingMore && !loading) {
        const nextPage = page + 1;
        setPage(nextPage);
        fetchBookmarks(nextPage, true, selectedFolder);
      }
    }, { threshold: 0.1 });
    if (loadMoreRef.current) observerRef.current.observe(loadMoreRef.current);
    return () => { if (observerRef.current) observerRef.current.disconnect(); };
  }, [hasMore, loadingMore, loading, page, fetchBookmarks, selectedFolder]);

  const handleRemoveBookmark = (itemId: number, type: "post" | "comment") => {
    setBookmarks((prev) => prev.filter((b) => !(b.id === itemId && b.type === type)));
    fetchFolders();
  };

  const handleMoveToFolder = async (postId: number, folderId: number | null) => {
    try {
      const res = await fetch(`/api/posts/${postId}/bookmark/folder`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ folderId }),
      });
      if (res.ok) {
        setBookmarks((prev) => prev.map((b) => (b.type === "post" && b.id === postId ? { ...b, folder_id: folderId ?? undefined } : b)));
        fetchFolders();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(err.error || "フォルダへの移動に失敗しました");
      }
    } catch (error) {
      console.error("Failed to move bookmark to folder:", error);
    }
  };

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-r border-border min-h-screen">
        <MobileHeader title="ブックマーク" />
        <div className="sticky top-0 md:top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
          <div className="hidden md:flex items-center gap-6 px-4 py-3">
            <button type="button" onClick={() => router.back()} className="rounded-full p-2 hover:bg-secondary transition-colors" aria-label="戻る">
              <ArrowLeft className="h-5 w-5" />
            </button>
            <h1 className="text-xl font-bold">すべてのブックマーク</h1>
          </div>
        </div>
        <div className="px-4 py-3 border-b border-border">
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
            <input type="text" placeholder="ブックマークを検索" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full bg-secondary rounded-full py-3 pl-12 pr-4 text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:bg-background" />
          </div>
        </div>
        {folders.length > 0 && (
          <div className="px-4 py-3 border-b border-border">
            <div className="flex items-center gap-2 overflow-x-auto pb-2">
              <button type="button" onClick={() => setSelectedFolder(null)} className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm whitespace-nowrap ${selectedFolder === null ? "bg-primary text-white" : "bg-secondary hover:bg-secondary/80"}`}>すべて</button>
              {folders.map((folder) => (
                <button key={folder.id} type="button" onClick={() => setSelectedFolder(folder.id)} className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm whitespace-nowrap group ${selectedFolder === folder.id ? "bg-primary text-white" : "bg-secondary hover:bg-secondary/80"}`}>
                  <Folder className="h-4 w-4" />{folder.name}<span className="text-xs opacity-70">({folder.bookmark_count})</span>
                  <button type="button" onClick={(e) => { e.stopPropagation(); handleDeleteFolder(folder.id); }} className="opacity-0 group-hover:opacity-100 hover:text-red-500" aria-label="フォルダを削除"><X className="h-3 w-3" /></button>
                </button>
              ))}
              <button type="button" onClick={() => setShowCreateFolder(true)} className="flex items-center gap-2 px-3 py-1.5 rounded-full text-sm bg-secondary hover:bg-secondary/80 whitespace-nowrap"><FolderPlus className="h-4 w-4" />新規</button>
            </div>
          </div>
        )}
        {loading ? <FeedSkeleton count={5} /> : bookmarks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 px-8 text-center">
            <h2 className="text-3xl font-bold text-foreground mb-2">ポストをブックマークに追加して保存する</h2>
            <p className="text-muted-foreground mb-6 max-w-sm">後で表示できるようにポストを保存する場合は、ブックマークに追加してください。</p>
            <button type="button" onClick={() => setShowCreateFolder(true)} className="px-6 py-3 bg-foreground text-background font-bold rounded-full hover:bg-foreground/90 transition-colors">新しいフォルダ</button>
          </div>
        ) : (
          <div>
            {bookmarks.filter((item) => searchQuery ? item.content.toLowerCase().includes(searchQuery.toLowerCase()) : true).map((item) => (
              <div key={`${item.type}-${item.id}`}>
                {item.type === "comment" && <div className="px-4 pt-2 text-sm text-muted-foreground">返信をブックマークしました</div>}
                <PostCard id={item.type === "comment" ? item.parent_post_id || item.id : item.id} username={item.display_name} handle={item.username} content={item.content} imageUrl={item.image_url || undefined} imageAlt={item.image_alt || undefined} timestamp={parseDbDate(item.created_at)} likes={item.likes_count} retweets={item.retweets_count || 0} replies={item.comments_count} views={item.views_count} avatarUrl={item.avatar_url || undefined} verified={false} isLiked={item.isLiked} isRetweeted={item.isRetweeted} isBookmarked={true} onBookmarkChange={() => handleRemoveBookmark(item.id, item.type)} />
                {item.type === "post" && folders.length > 0 && (
                  <div className="flex items-center gap-2 px-4 pb-3 text-sm text-muted-foreground">
                    <Folder className="h-4 w-4" />
                    <select
                      value={item.folder_id ?? ""}
                      onChange={(e) => handleMoveToFolder(item.id, e.target.value ? parseInt(e.target.value) : null)}
                      className="bg-secondary rounded-full px-3 py-1 text-foreground"
                      aria-label="フォルダを選択"
                    >
                      <option value="">フォルダなし</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>{f.name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            ))}
            <div ref={loadMoreRef} className="h-10">{loadingMore && <div className="flex justify-center py-4"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>}</div>
          </div>
        )}
      </main>
      <RightSidebar />
      {showCreateFolder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setShowCreateFolder(false)}>
          <div className="bg-background rounded-2xl w-full max-w-md mx-4 p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-xl font-bold mb-4">新しいフォルダを作成</h2>
            <input type="text" value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} placeholder="フォルダ名" className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary mb-4" maxLength={50} autoFocus />
            <div className="flex gap-3">
              <button type="button" onClick={() => setShowCreateFolder(false)} className="flex-1 py-2 rounded-full border border-border hover:bg-secondary/50 font-bold">キャンセル</button>
              <button type="button" onClick={handleCreateFolder} disabled={!newFolderName.trim()} className="flex-1 py-2 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 disabled:opacity-50">作成</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
