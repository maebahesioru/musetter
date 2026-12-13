"use client";

import { useState, useEffect } from "react";
import { FileText, AlertTriangle, Search, Loader2, Trash2 } from "lucide-react";
import { useToast } from "@/components/common/Toast";
import { useAdmin } from "../context";
import { parseDbDate } from "@/lib/utils/date";

interface AdminPost {
  id: number;
  user_id: number;
  content: string;
  image_url: string | null;
  created_at: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

export default function PostsPage() {
  const { getAdminToken, isReady } = useAdmin();
  const { success, error: showError } = useToast();
  const [posts, setPosts] = useState<AdminPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [spamPattern, setSpamPattern] = useState("");

  const fetchPosts = async (searchQuery?: string) => {
    const token = getAdminToken();
    if (!token) { setLoading(false); return; }
    setLoading(true);
    try {
      const params = searchQuery ? `?search=${encodeURIComponent(searchQuery)}` : "";
      const res = await fetch(`/api/admin/posts${params}`, { headers: { "X-Admin-Token": token } });
      if (res.ok) setPosts(await res.json());
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  useEffect(() => { if (isReady) fetchPosts(); }, [isReady]);

  const handleDeletePost = async (postId: number) => {
    const token = getAdminToken();
    if (!token || !confirm("この投稿を削除しますか？")) return;
    try {
      const res = await fetch(`/api/admin/posts?id=${postId}`, { method: "DELETE", headers: { "X-Admin-Token": token } });
      if (res.ok) { success("投稿を削除しました"); setPosts((prev) => prev.filter((p) => p.id !== postId)); }
      else showError("削除に失敗しました");
    } catch { showError("削除に失敗しました"); }
  };

  const handleDeleteSpam = async () => {
    const token = getAdminToken();
    if (!token || !spamPattern || !confirm(`"${spamPattern}"を含む投稿を全て削除しますか？`)) return;
    try {
      const res = await fetch(`/api/admin/posts?pattern=${encodeURIComponent(spamPattern)}`, { method: "DELETE", headers: { "X-Admin-Token": token } });
      if (res.ok) { const data = await res.json(); success(data.message); setSpamPattern(""); fetchPosts(); }
      else showError("削除に失敗しました");
    } catch { showError("削除に失敗しました"); }
  };

  return (
    <div className="p-4 space-y-6">
      <div className="flex items-center gap-2 mb-4">
        <FileText className="h-5 w-5" />
        <h2 className="text-lg font-semibold">投稿管理</h2>
      </div>

      <div className="flex gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && fetchPosts(search)}
            placeholder="投稿を検索..."
            className="w-full pl-10 pr-4 py-2 bg-secondary rounded-lg border border-border"
          />
        </div>
        <button
          onClick={() => fetchPosts(search)}
          className="px-4 py-2 bg-primary text-primary-foreground rounded-lg"
        >
          検索
        </button>
      </div>

      <div className="p-4 bg-destructive/10 border border-destructive/20 rounded-lg">
        <div className="flex items-center gap-2 mb-2">
          <AlertTriangle className="h-4 w-4 text-destructive" />
          <span className="font-medium text-destructive">スパム一括削除</span>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={spamPattern}
            onChange={(e) => setSpamPattern(e.target.value)}
            placeholder="削除するパターン..."
            className="flex-1 px-3 py-2 bg-background rounded-lg border border-border"
          />
          <button
            onClick={handleDeleteSpam}
            disabled={!spamPattern}
            className="px-4 py-2 bg-destructive text-destructive-foreground rounded-lg disabled:opacity-50"
          >
            一括削除
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : posts.length === 0 ? (
        <p className="text-center text-muted-foreground py-8">投稿がありません</p>
      ) : (
        <div className="space-y-3">
          {posts.map((post) => (
            <div key={post.id} className="p-4 bg-card border border-border rounded-lg">
              <div className="flex justify-between items-start">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-medium">{post.display_name}</span>
                    <span className="text-muted-foreground">@{post.username}</span>
                  </div>
                  <p className="text-sm break-words">{post.content}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {parseDbDate(post.created_at).toLocaleString()}
                  </p>
                </div>
                <button
                  onClick={() => handleDeletePost(post.id)}
                  className="p-2 text-destructive hover:bg-destructive/10 rounded-lg"
                  title="削除"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
