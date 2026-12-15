"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  MoreHorizontal,
  MessageCircle,
  Repeat2,
  ThumbsUp,
  ThumbsDown,
  BarChart2,
  Bookmark,
  Upload,
  Pencil,
} from "lucide-react";
// ThumbsUp = 抜ける👍, ThumbsDown = ﾀﾀﾅｲ👎
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";
import { ShareMenu } from "@/components/feed/ShareMenu";
import { formatCount } from "@/lib/utils/format";
import { parseDbDate } from "@/lib/utils/date";

interface ParentPost {
  id: number;
  content: string;
  created_at: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  likes_count: number;
  dislikes_count: number;
  comments_count: number;
  views_count: number;
  retweets_count: number;
  isLiked?: boolean;
  isDisliked?: boolean;
  isRetweeted?: boolean;
  isBookmarked?: boolean;
}

interface ParentPostSectionProps {
  parentPost: ParentPost;
  postId: number;
  onLike: () => void;
  onDislike: () => void;
  onRetweet: () => void;
  onBookmark: () => void;
}

export function ParentPostSection({
  parentPost,
  postId,
  onLike,
  onDislike,
  onRetweet,
  onBookmark,
}: ParentPostSectionProps) {
  const router = useRouter();
  const [showRetweetMenu, setShowRetweetMenu] = useState(false);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const retweetMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (retweetMenuRef.current && !retweetMenuRef.current.contains(event.target as Node)) {
        setShowRetweetMenu(false);
      }
    };

    if (showRetweetMenu) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showRetweetMenu]);

  return (
    <article
      className="px-4 pt-3 pb-0 hover:bg-secondary/50 transition-colors cursor-pointer"
      onClick={() => router.push(`/post/${postId}`)}
    >
      <div className="flex gap-3">
        <div className="relative flex flex-col items-center flex-shrink-0">
          <img
            src={parentPost.avatar_url || "/default-avatar-v3.png"}
            alt={parentPost.display_name}
            className="h-10 w-10 rounded-full object-cover"
          />
          <div className="w-0.5 flex-1 bg-muted-foreground/30 mt-1 min-h-[calc(100%+12px)]" />
        </div>
        <div className="flex-1 min-w-0 pb-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1 flex-wrap min-w-0">
              <span className="font-bold text-foreground truncate">{parentPost.display_name}</span>
              <span className="text-muted-foreground truncate">@{parentPost.username}</span>
              <span className="text-muted-foreground">·</span>
              <span className="text-muted-foreground whitespace-nowrap" suppressHydrationWarning>
                {formatDistanceToNow(parseDbDate(parentPost.created_at), { locale: ja })}
              </span>
            </div>
            <MoreHorizontal className="h-5 w-5 text-muted-foreground" />
          </div>
          <p className="mt-0.5 text-[15px] text-foreground whitespace-pre-wrap leading-normal break-words">
            {parentPost.content}
          </p>
          <div className="mt-3 flex items-center -ml-2">
            {/* 返信 */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                router.push(`/post/${postId}`);
              }}
              className="group flex items-center text-muted-foreground hover:text-primary transition-colors flex-1"
              aria-label="返信"
            >
              <div className="rounded-full p-2 group-hover:bg-primary/10">
                <MessageCircle className="h-[18px] w-[18px]" />
              </div>
              <span className="text-[13px]">{formatCount(parentPost.comments_count)}</span>
            </button>

            {/* リツイート */}
            <div className="relative flex-1" ref={retweetMenuRef} onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setShowRetweetMenu(!showRetweetMenu)}
                className={`group flex items-center transition-colors ${
                  parentPost.isRetweeted ? "text-green-500" : "text-muted-foreground hover:text-green-500"
                }`}
                aria-label="リツイート"
              >
                <div className="rounded-full p-2 group-hover:bg-green-500/10">
                  <Repeat2 className="h-[18px] w-[18px]" />
                </div>
                <span className="text-[13px]">{formatCount(parentPost.retweets_count)}</span>
              </button>
              {showRetweetMenu && (
                <div className="absolute left-0 top-full mt-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap dropdown-menu">
                  <button
                    type="button"
                    onClick={() => {
                      onRetweet();
                      setShowRetweetMenu(false);
                    }}
                    className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
                  >
                    <Repeat2 className="h-5 w-5 flex-shrink-0" />
                    {parentPost.isRetweeted ? "リポストを取り消す" : "リポスト"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRetweetMenu(false)}
                    className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
                  >
                    <Pencil className="h-5 w-5 flex-shrink-0" />
                    引用
                  </button>
                </div>
              )}
            </div>

            {/* 抜ける👍 */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onLike();
              }}
              className={`group flex items-center transition-colors flex-1 ${
                parentPost.isLiked ? "text-green-500" : "text-muted-foreground hover:text-green-500"
              }`}
              aria-label={parentPost.isLiked ? "抜けるを取り消す" : "抜ける"}
              aria-pressed={parentPost.isLiked || false}
            >
              <div className="rounded-full p-2 group-hover:bg-green-500/10">
                <ThumbsUp className={`h-[18px] w-[18px] ${parentPost.isLiked ? "fill-green-500" : ""}`} />
              </div>
              <span className="text-[13px]">{formatCount(parentPost.likes_count)}</span>
            </button>

            {/* ﾀﾀﾅｲ👎 */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDislike();
              }}
              className={`group flex items-center transition-colors flex-1 ${
                parentPost.isDisliked ? "text-red-500" : "text-muted-foreground hover:text-red-500"
              }`}
              aria-label={parentPost.isDisliked ? "ﾀﾀﾅｲを取り消す" : "ﾀﾀﾅｲ"}
              aria-pressed={parentPost.isDisliked || false}
            >
              <div className="rounded-full p-2 group-hover:bg-red-500/10">
                <ThumbsDown className={`h-[18px] w-[18px] ${parentPost.isDisliked ? "fill-red-500" : ""}`} />
              </div>
              <span className="text-[13px]">{formatCount(parentPost.dislikes_count)}</span>
            </button>

            {/* 表示数 */}
            <button
              type="button"
              onClick={(e) => e.stopPropagation()}
              className="group flex items-center text-muted-foreground hover:text-primary transition-colors flex-1"
              aria-label="表示"
            >
              <div className="rounded-full p-2 group-hover:bg-primary/10">
                <BarChart2 className="h-[18px] w-[18px]" />
              </div>
              <span className="text-[13px]">{formatCount(parentPost.views_count)}</span>
            </button>

            {/* ブックマーク・共有 */}
            <div className="flex items-center ml-auto" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={onBookmark}
                className={`group rounded-full p-2 transition-colors ${
                  parentPost.isBookmarked ? "text-[#1d9bf0]" : "text-muted-foreground hover:text-primary"
                } hover:bg-primary/10`}
                aria-label={parentPost.isBookmarked ? "ブックマークを解除" : "ブックマーク"}
                aria-pressed={!!parentPost.isBookmarked}
              >
                <Bookmark className={`h-[18px] w-[18px] ${parentPost.isBookmarked ? "fill-[#1d9bf0] stroke-[#1d9bf0]" : ""}`} />
              </button>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowShareMenu(!showShareMenu)}
                  className="group rounded-full p-2 text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
                  aria-label="共有"
                >
                  <Upload className="h-[18px] w-[18px]" />
                </button>
                <ShareMenu
                  isOpen={showShareMenu}
                  onClose={() => setShowShareMenu(false)}
                  postId={postId}
                  postContent={parentPost.content}
                  position="top"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
