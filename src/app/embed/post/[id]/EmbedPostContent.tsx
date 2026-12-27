"use client";

import { Heart, MessageCircle, Repeat2 } from "lucide-react";
import { useEffect, useState } from "react";

import type { GET as PostsRoute } from "@/app/api/posts/[id]/route";
import { Avatar, CHECK } from "@/components/base";
import { getJson } from "@/lib/apiAuth";
import type { Post } from "@/lib/contentTypes";
import { ago } from "@/lib/utils/format";

export default function EmbedPostPage({ id }: { id: string }) {
  const [post, setPost] = useState<Post | null>(null),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    getJson<typeof PostsRoute>("/api/posts/" + id)
      .then(setPost)
      .catch((e: unknown) => console.error("Failed to fetch post:", e))
      .finally(() => setLoading(false));
  }, [id]);
  useEffect(() => {
    const report = () =>
      window.parent.postMessage(
        { type: "musetter-embed-height", postId: id, height: document.body.scrollHeight },
        "*",
      );
    report();
    window.addEventListener("resize", report);
    return () => window.removeEventListener("resize", report);
  }, [id, post]);
  if (loading)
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
  if (!post)
    return (
      <div className="p-4 bg-white rounded-xl border border-gray-200 text-center text-gray-500">
        投稿が見つかりません
      </div>
    );
  const link = {
    href: window.location.origin + "/post/" + post.id,
    target: "_blank",
    rel: "noopener noreferrer",
  };
  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden font-sans">
      <a {...link} className="block p-4 hover:bg-gray-50 transition-colors">
        <div className="flex items-start gap-3 mb-3">
          <Avatar
            src={post.avatar_url}
            alt={post.display_name}
            c="w-10 h-10 rounded-full object-cover"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1">
              <span className="font-bold text-gray-900 truncate">{post.display_name}</span>
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-blue-500">
                <path d={CHECK} />
              </svg>
            </div>
            <span className="text-gray-500 text-sm">@{post.username}</span>
          </div>
          <img src="/logo.png" alt="Musetter" className="w-6 h-6" />
        </div>
        <p className="text-gray-900 text-[15px] whitespace-pre-wrap mb-3 leading-relaxed">
          {post.content}
        </p>
        {post.image_url && (
          <div className="mb-3 rounded-xl overflow-hidden border border-gray-200">
            <img
              src={post.image_url.split(",")[0]}
              alt="投稿画像"
              className="w-full max-h-80 object-cover"
            />
          </div>
        )}
        <p className="text-gray-500 text-sm mb-3" suppressHydrationWarning>
          {ago(post.created_at, true)}
        </p>
        <div className="flex items-center gap-6 pt-3 border-t border-gray-100">
          {(
            [
              ["comments", MessageCircle, post.comments_count],
              ["retweets", Repeat2, post.retweets_count],
              ["likes", Heart, post.likes_count],
            ] as const
          ).map(([key, Icon, n]) => (
            <div key={key} className="flex items-center gap-1 text-gray-500">
              <Icon className="w-4 h-4" />
              <span className="text-sm">{n}</span>
            </div>
          ))}
        </div>
      </a>
      <div className="px-4 py-2 bg-gray-50 border-t border-gray-200">
        <a {...link} className="text-blue-500 text-sm hover:underline">
          Musetterで会話を読む
        </a>
      </div>
    </div>
  );
}
