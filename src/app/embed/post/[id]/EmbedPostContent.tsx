"use client";

import { useState, useEffect } from "react";
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";
import { Heart, MessageCircle, Repeat2 } from "lucide-react";
import { parseDbDate } from "@/lib/utils/date";

interface Post {
  id: number;
  content: string;
  image_url: string | null;
  likes_count: number;
  comments_count: number;
  retweets_count: number;
  created_at: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

export default function EmbedPostPage({ id }: { id: string }) {
  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchPost = async () => {
      try {
        const res = await fetch(`/api/posts/${id}`);
        if (res.ok) {
          setPost(await res.json());
        }
      } catch (e) {
        console.error("Failed to fetch post:", e);
      } finally {
        setLoading(false);
      }
    };
    fetchPost();
  }, [id]);

  // 親ウィンドウに高さを通知
  useEffect(() => {
    const sendHeight = () => {
      const height = document.body.scrollHeight;
      
      // 埋め込み先は任意の外部サイトなので親オリジンは事前に分からない。
      // 受信側（public/embed.js）が event.origin を自オリジンに限定して検証するため "*" で送る。
      // 送信内容は postId と高さのみ。
      window.parent.postMessage(
        { type: "musetter-embed-height", postId: id, height },
        "*"
      );
    };
    sendHeight();
    window.addEventListener("resize", sendHeight);
    return () => window.removeEventListener("resize", sendHeight);
  }, [id, post]);

  if (loading) {
    return (
      <div className="p-4 bg-white rounded-xl border border-gray-200">
        <div className="animate-pulse space-y-3">
          <div className="flex gap-3">
            <div className="w-10 h-10 bg-gray-200 rounded-full" />
            <div className="flex-1 space-y-2">
              <div className="h-4 bg-gray-200 rounded w-1/3" />
              <div className="h-3 bg-gray-200 rounded w-1/4" />
            </div>
          </div>
          <div className="h-4 bg-gray-200 rounded w-full" />
          <div className="h-4 bg-gray-200 rounded w-2/3" />
        </div>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="p-4 bg-white rounded-xl border border-gray-200 text-center text-gray-500">
        投稿が見つかりません
      </div>
    );
  }

  const siteUrl = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden font-sans">
      <a
        href={`${siteUrl}/post/${post.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className="block p-4 hover:bg-gray-50 transition-colors"
      >
        {/* ヘッダー */}
        <div className="flex items-start gap-3 mb-3">
          <img
            src={post.avatar_url || "/default-avatar-v2.png"}
            alt={post.display_name}
            className="w-10 h-10 rounded-full object-cover"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1">
              <span className="font-bold text-gray-900 truncate">{post.display_name}</span>
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-blue-500">
                <path d="M22.5 12.5c0-1.58-.875-2.95-2.148-3.6.154-.435.238-.905.238-1.4 0-2.21-1.71-3.998-3.818-3.998-.47 0-.92.084-1.336.25C14.818 2.415 13.51 1.5 12 1.5s-2.816.917-3.437 2.25c-.415-.165-.866-.25-1.336-.25-2.11 0-3.818 1.79-3.818 4 0 .495.083.965.238 1.4-1.272.65-2.147 2.018-2.147 3.6 0 1.495.782 2.798 1.942 3.486-.02.17-.032.34-.032.514 0 2.21 1.708 4 3.818 4 .47 0 .92-.086 1.335-.25.62 1.334 1.926 2.25 3.437 2.25 1.512 0 2.818-.916 3.437-2.25.415.163.865.248 1.336.248 2.11 0 3.818-1.79 3.818-4 0-.174-.012-.344-.033-.513 1.158-.687 1.943-1.99 1.943-3.484zm-6.616-3.334l-4.334 6.5c-.145.217-.382.334-.625.334-.143 0-.288-.04-.416-.126l-.115-.094-2.415-2.415c-.293-.293-.293-.768 0-1.06s.768-.294 1.06 0l1.77 1.767 3.825-5.74c.23-.345.696-.436 1.04-.207.346.23.44.696.21 1.04z" />
              </svg>
            </div>
            <span className="text-gray-500 text-sm">@{post.username}</span>
          </div>
          <img src="/logo.png" alt="Musetter" className="w-6 h-6" />
        </div>

        {/* 本文 */}
        <p className="text-gray-900 text-[15px] whitespace-pre-wrap mb-3 leading-relaxed">
          {post.content}
        </p>

        {/* 画像 */}
        {post.image_url && (
          <div className="mb-3 rounded-xl overflow-hidden border border-gray-200">
            <img
              src={post.image_url.split(",")[0]}
              alt="投稿画像"
              className="w-full max-h-80 object-cover"
            />
          </div>
        )}

        {/* 日時 */}
        <p className="text-gray-500 text-sm mb-3" suppressHydrationWarning>
          {formatDistanceToNow(parseDbDate(post.created_at), { locale: ja, addSuffix: true })}
        </p>

        {/* エンゲージメント */}
        <div className="flex items-center gap-6 pt-3 border-t border-gray-100">
          <div className="flex items-center gap-1 text-gray-500">
            <MessageCircle className="w-4 h-4" />
            <span className="text-sm">{post.comments_count}</span>
          </div>
          <div className="flex items-center gap-1 text-gray-500">
            <Repeat2 className="w-4 h-4" />
            <span className="text-sm">{post.retweets_count}</span>
          </div>
          <div className="flex items-center gap-1 text-gray-500">
            <Heart className="w-4 h-4" />
            <span className="text-sm">{post.likes_count}</span>
          </div>
        </div>
      </a>

      {/* フッター */}
      <div className="px-4 py-2 bg-gray-50 border-t border-gray-200">
        <a
          href={`${siteUrl}/post/${post.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-500 text-sm hover:underline"
        >
          Musetterで会話を読む
        </a>
      </div>
    </div>
  );
}
