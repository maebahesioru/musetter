"use client";

import { useState, useEffect, useRef } from "react";
import { useMaxPostLength } from "@/lib/hooks/useMaxPostLength";
import { X, Plus, Image, Smile, Trash2 } from "lucide-react";
import { useToast } from "@/components/common/Toast";
import { authHeaders } from "@/lib/apiAuth";

interface ThreadPost {
  id: string;
  content: string;
  mediaFile: File | null;
  mediaPreview: string | null;
}

interface ThreadComposerProps {
  isOpen?: boolean;
  onClose: () => void;
  onThreadCreated?: () => void;
}

export function ThreadComposer({ isOpen = true, onClose, onThreadCreated }: ThreadComposerProps) {
  const maxPostLength = useMaxPostLength();
  const { success, error: showError } = useToast();
  const [posts, setPosts] = useState<ThreadPost[]>([
    { id: "1", content: "", mediaFile: null, mediaPreview: null },
  ]);
  const [isPosting, setIsPosting] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const fileInputRefs = useRef<{ [key: string]: HTMLInputElement | null }>({});

  useEffect(() => {
    const fetchAvatar = async () => {
      const userId = localStorage.getItem("userId");
      if (userId) {
        try {
          const res = await fetch(`/api/users/${userId}`);
          if (res.ok) {
            const user = await res.json();
            setAvatarUrl(user.avatar_url);
          }
        } catch (e) {
          console.error("Failed to fetch user:", e);
        }
      }
    };
    fetchAvatar();
  }, []);

  const addPost = () => {
    if (posts.length >= 25) return;
    setPosts([
      ...posts,
      { id: Date.now().toString(), content: "", mediaFile: null, mediaPreview: null },
    ]);
  };

  const removePost = (id: string) => {
    if (posts.length <= 1) return;
    setPosts(posts.filter((p) => p.id !== id));
  };

  const updatePostContent = (id: string, content: string) => {
    setPosts(posts.map((p) => (p.id === id ? { ...p, content } : p)));
  };

  const handleFileSelect = (id: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      setPosts(
        posts.map((p) =>
          p.id === id ? { ...p, mediaFile: file, mediaPreview: reader.result as string } : p
        )
      );
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const removeMedia = (id: string) => {
    setPosts(posts.map((p) => (p.id === id ? { ...p, mediaFile: null, mediaPreview: null } : p)));
  };

  const canPost = posts.some((p) => p.content.trim() || p.mediaFile);

  const handlePost = async () => {
    if (!canPost || isPosting) return;

    const userId = localStorage.getItem("userId");
    if (!userId) {
      showError("ログインしてください");
      return;
    }

    setIsPosting(true);
    try {
      let previousPostId: number | null = null;

      for (const post of posts) {
        if (!post.content.trim() && !post.mediaFile) continue;

        let imageUrl = null;
        if (post.mediaFile) {
          const formData = new FormData();
          formData.append("file", post.mediaFile);
          formData.append("type", "post");

          const uploadRes = await fetch("/api/upload", {
            method: "POST",
            headers: authHeaders(),
            body: formData,
          });

          if (uploadRes.ok) {
            const uploadData = await uploadRes.json();
            imageUrl = uploadData.url;
          }
        }

        const postData: Record<string, unknown> = {
          userId: parseInt(userId),
          content: post.content.trim(),
          imageUrl,
        };

        // スレッドの場合、前の投稿への返信として投稿
        if (previousPostId) {
          postData.replyToId = previousPostId;
        }

        const res = await fetch("/api/posts", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify(postData),
        });

        if (res.ok) {
          const data = await res.json();
          previousPostId = data.id;
        } else {
          throw new Error("投稿に失敗しました");
        }
      }

      success("スレッドを投稿しました");
      onClose();
      onThreadCreated?.();
    } catch (e) {
      console.error("Thread post error:", e);
      showError("スレッドの投稿に失敗しました");
    } finally {
      setIsPosting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 overflow-y-auto py-10">
      <div className="rounded-2xl w-full max-w-xl mx-4 overflow-hidden shadow-xl border border-border dropdown-menu">
        {/* ヘッダー */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 hover:bg-secondary"
            aria-label="閉じる"
          >
            <X className="h-5 w-5" />
          </button>
          <span className="font-bold">スレッドを作成</span>
          <button
            type="button"
            onClick={handlePost}
            disabled={!canPost || isPosting}
            className="px-4 py-1.5 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 disabled:opacity-50"
          >
            {isPosting ? "投稿中..." : "すべて投稿"}
          </button>
        </div>

        {/* スレッド投稿リスト */}
        <div className="max-h-[60vh] overflow-y-auto">
          {posts.map((post, index) => (
            <div key={post.id} className="p-4 border-b border-border">
              <div className="flex gap-3">
                <div className="flex flex-col items-center">
                  <img
                    src={avatarUrl || "/default-avatar-v2.png"}
                    alt="アバター"
                    className="h-10 w-10 rounded-full object-cover"
                  />
                  {index < posts.length - 1 && (
                    <div className="w-0.5 flex-1 bg-muted-foreground/30 mt-2" />
                  )}
                </div>
                <div className="flex-1">
                  <div className="flex items-start justify-between">
                    <span className="text-sm text-muted-foreground">
                      {index + 1}/{posts.length}
                    </span>
                    {posts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removePost(post.id)}
                        className="p-1 rounded-full hover:bg-secondary text-muted-foreground hover:text-destructive"
                        aria-label="削除"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <textarea
                    value={post.content}
                    onChange={(e) => updatePostContent(post.id, e.target.value)}
                    placeholder={index === 0 ? "スレッドを始めましょう" : "続きを追加..."}
                    className="w-full min-h-[80px] bg-transparent text-foreground text-[15px] outline-none resize-none mt-1 placeholder:text-muted-foreground"
                    maxLength={maxPostLength}
                  />
                  {post.mediaPreview && (
                    <div className="relative mt-2">
                      <img
                        src={post.mediaPreview}
                        alt="プレビュー"
                        className="max-h-40 rounded-lg object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removeMedia(post.id)}
                        className="absolute top-2 right-2 p-1 rounded-full bg-black/70 text-white hover:bg-black/90"
                        aria-label="メディアを削除"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-2 mt-2">
                    <input
                      ref={(el) => { fileInputRefs.current[post.id] = el; }}
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleFileSelect(post.id, e)}
                      className="hidden"
                      aria-label="画像ファイルを選択"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRefs.current[post.id]?.click()}
                      className="p-2 rounded-full hover:bg-primary/10 text-primary"
                      aria-label="画像を追加"
                    >
                      <Image className="h-5 w-5" />
                    </button>
                    <span className={`text-xs ml-auto ${post.content.length > 260 ? "text-red-500" : "text-muted-foreground"}`}>
                      {post.content.length}/{maxPostLength}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* 追加ボタン */}
        {posts.length < 25 && (
          <div className="p-4 border-t border-border">
            <button
              type="button"
              onClick={addPost}
              className="flex items-center gap-2 text-primary hover:underline"
            >
              <Plus className="h-5 w-5" />
              別のポストを追加
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
