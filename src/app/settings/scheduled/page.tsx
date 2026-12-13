"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Calendar, Trash2, Pencil, Loader2 } from "lucide-react";
import { useToast } from "@/components/common/Toast";
import { parseDbDate } from "@/lib/utils/date";
import { useMaxPostLength } from "@/lib/hooks/useMaxPostLength";
import { authHeaders } from "@/lib/apiAuth";

interface ScheduledPost {
  id: number;
  content: string;
  image_url: string | null;
  image_alt?: string | null;
  scheduled_at: string;
  created_at: string;
}

// image_alt は {"0":"alt"} 形式の JSON。壊れた値でも表示を止めない。
function parseScheduledAlt(raw?: string | null): string {
  if (!raw) return "添付画像";
  try {
    const parsed = JSON.parse(raw);
    const first = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>)["0"] : null;
    return typeof first === "string" && first.trim() ? first.trim() : "添付画像";
  } catch {
    return "添付画像";
  }
}

export default function ScheduledPostsPage() {
  const router = useRouter();
  const { success, error: showError } = useToast();
  const [posts, setPosts] = useState<ScheduledPost[]>([]);
  const maxPostLength = useMaxPostLength();
  const [loading, setLoading] = useState(true);
  const [editingPost, setEditingPost] = useState<ScheduledPost | null>(null);
  const [editContent, setEditContent] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editTime, setEditTime] = useState("");

  useEffect(() => {
    fetchScheduledPosts();
  }, []);

  const fetchScheduledPosts = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) {
      router.push("/i/flow/login");
      return;
    }
    try {
      const res = await fetch(`/api/posts/scheduled?userId=${userId}`);
      if (res.ok) {
        const data = await res.json();
        setPosts(data);
      }
    } catch (e) {
      console.error("Failed to fetch scheduled posts:", e);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (postId: number) => {
    if (!confirm("この予約投稿を削除しますか？")) return;
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try {
      const res = await fetch("/api/posts/scheduled", {
        method: "DELETE",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ userId: parseInt(userId), postId }),
      });
      if (res.ok) {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
        success("予約投稿を削除しました");
      } else {
        showError("削除に失敗しました");
      }
    } catch {
      showError("削除に失敗しました");
    }
  };

  const handleEdit = (post: ScheduledPost) => {
    setEditingPost(post);
    setEditContent(post.content);
    const date = parseDbDate(post.scheduled_at);
    const pad = (n: number) => String(n).padStart(2, "0");
    setEditDate(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`);
    setEditTime(`${pad(date.getHours())}:${pad(date.getMinutes())}`);
  };

  const handleSaveEdit = async () => {
    if (!editingPost) return;
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try {
      const scheduledAt = new Date(`${editDate}T${editTime}`).toISOString();
      const res = await fetch("/api/posts/scheduled", {
        method: "PUT",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          userId: parseInt(userId),
          postId: editingPost.id,
          content: editContent,
          scheduledAt,
        }),
      });
      if (res.ok) {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === editingPost.id
              ? { ...p, content: editContent, scheduled_at: scheduledAt }
              : p
          )
        );
        setEditingPost(null);
        success("予約投稿を更新しました");
      } else {
        showError("更新に失敗しました");
      }
    } catch {
      showError("更新に失敗しました");
    }
  };

  const formatScheduledDate = (dateStr: string) => {
    const date = parseDbDate(dateStr);
    return date.toLocaleString("ja-JP", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="flex-1 border-r border-border max-w-[600px]">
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
          <h2 className="text-xl font-bold">予約投稿</h2>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : posts.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 px-8 text-center">
          <Calendar className="h-12 w-12 text-muted-foreground mb-4" />
          <h3 className="text-xl font-bold mb-2">予約投稿はありません</h3>
          <p className="text-muted-foreground">
            投稿作成時に予約設定をすると、ここに表示されます。
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border">
          {posts.map((post) => (
            <div key={post.id} className="p-4 hover:bg-secondary/30">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <p className="text-[15px] whitespace-pre-wrap break-words">
                    {post.content}
                  </p>
                  {post.image_url && (
                    <div className="mt-2">
                      <img
                        src={post.image_url.split(",")[0]}
                        alt={parseScheduledAlt(post.image_alt)}
                        className="max-h-40 rounded-lg object-cover"
                      />
                    </div>
                  )}
                  <div className="flex items-center gap-2 mt-2 text-sm text-muted-foreground">
                    <Calendar className="h-4 w-4" />
                    <span>{formatScheduledDate(post.scheduled_at)}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleEdit(post)}
                    className="p-2 rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground"
                    aria-label="編集"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(post.id)}
                    className="p-2 rounded-full hover:bg-red-500/10 text-muted-foreground hover:text-red-500"
                    aria-label="削除"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 編集モーダル */}
      {editingPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-background rounded-2xl w-full max-w-md mx-4 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <h3 className="font-bold text-lg">予約投稿を編集</h3>
              <button
                type="button"
                onClick={() => setEditingPost(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-4">
              <div>
                <label htmlFor="edit-content" className="block text-sm font-medium mb-1">内容</label>
                <textarea
                  id="edit-content"
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="w-full h-32 p-3 rounded-lg border border-border bg-background resize-none outline-none focus:border-primary"
                  maxLength={maxPostLength}
                  aria-describedby="edit-content-count"
                />
                <p id="edit-content-count" className="text-xs text-muted-foreground text-right">
                  {editContent.length}/{maxPostLength}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="edit-date" className="block text-sm font-medium mb-1">日付</label>
                  <input
                    id="edit-date"
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    min={new Date().toISOString().split("T")[0]}
                    className="w-full p-2 rounded-lg border border-border bg-background outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label htmlFor="edit-time" className="block text-sm font-medium mb-1">時間</label>
                  <input
                    id="edit-time"
                    type="time"
                    value={editTime}
                    onChange={(e) => setEditTime(e.target.value)}
                    className="w-full p-2 rounded-lg border border-border bg-background outline-none focus:border-primary"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingPost(null)}
                  className="flex-1 py-2 rounded-full border border-border hover:bg-secondary/50 font-bold"
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={!editContent.trim()}
                  className="flex-1 py-2 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 disabled:opacity-50"
                >
                  保存
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
