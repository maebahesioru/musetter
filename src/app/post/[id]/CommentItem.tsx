"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  MessageCircle,
  Repeat2,
  Heart,
  ThumbsDown,
  BarChart2,
  Bookmark,
  Upload,
  Trash2,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";
import { ShareMenu } from "@/components/feed/ShareMenu";
import { HashtagText, MediaDisplay } from "@/components/common";
import { TranslateText } from "@/components/common/TranslateText";
import { formatCount } from "@/lib/utils/format";
import { parseDbDate } from "@/lib/utils/date";

interface Comment {
  id: number;
  content: string;
  created_at: string;
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  likes_count: number;
  dislikes_count: number;
  retweets_count: number;
  views_count: number;
  isLiked?: boolean;
  isDisliked?: boolean;
  isRetweeted?: boolean;
  isBookmarked?: boolean;
  image_url?: string | null;
}

interface CommentItemProps {
  comment: Comment;
  postId: number;
  onLike: (commentId: number, currentlyLiked: boolean) => void;
  onDislike: (commentId: number, currentlyDisliked: boolean) => void;
  onRetweet: (commentId: number, currentlyRetweeted: boolean) => void;
  onBookmark: (commentId: number, currentlyBookmarked: boolean) => void;
  showTopConnector?: boolean;
  currentUserId?: number | null;
  onDelete?: (commentId: number) => void;
}

export function CommentItem({
  comment,
  postId,
  onLike,
  onDislike,
  onRetweet,
  onBookmark,
  showTopConnector = false,
  currentUserId = null,
  onDelete,
}: CommentItemProps) {
  const router = useRouter();
  const [showRetweetMenu, setShowRetweetMenu] = useState(false);
  const [showShareMenu, setShowShareMenu] = useState(false);

  return (
    <article
      className="border-b border-border px-4 py-3 hover:bg-secondary/50 transition-colors cursor-pointer"
      onClick={() => router.push(`/comment/${comment.id}`)}
    >
      <div className="flex gap-3">
        <div className="flex flex-col items-center flex-shrink-0">
          {showTopConnector && <div className="w-0.5 h-2 bg-muted-foreground/30 -mt-3" />}
          <img
            src={comment.avatar_url || "/default-avatar-v3.png"}
            alt={comment.display_name}
            className="h-10 w-10 rounded-full object-cover cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              router.push(`/${comment.username}`);
            }}
          />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 flex-wrap min-w-0">
            <span
              className="font-bold text-foreground hover:underline cursor-pointer truncate"
              onClick={(e) => {
                e.stopPropagation();
                router.push(`/${comment.username}`);
              }}
            >
              {comment.display_name}
            </span>
            <span className="text-muted-foreground truncate">@{comment.username}</span>
            <span className="text-muted-foreground">·</span>
            <span className="text-muted-foreground whitespace-nowrap" suppressHydrationWarning>
              {formatDistanceToNow(parseDbDate(comment.created_at), { locale: ja })}
            </span>
          </div>
          <p className="mt-0.5 text-[15px] text-foreground whitespace-pre-wrap leading-normal break-words">
            <HashtagText content={comment.content} />
          </p>
          <TranslateText text={comment.content} />
          {comment.image_url && (
            <div className="mt-2" onClick={(e) => e.stopPropagation()}>
              <MediaDisplay url={comment.image_url} />
            </div>
          )}

          <div className="mt-3 flex items-center -ml-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                router.push(`/comment/${comment.id}`);
              }}
              className="group flex items-center text-muted-foreground hover:text-primary transition-colors flex-1"
              aria-label="返信"
            >
              <div className="rounded-full p-2 group-hover:bg-primary/10">
                <MessageCircle className="h-[18px] w-[18px]" />
              </div>
            </button>

            <div className="relative flex-1" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setShowRetweetMenu(!showRetweetMenu)}
                className={`group flex items-center transition-colors ${
                  comment.isRetweeted ? "text-green-500" : "text-muted-foreground hover:text-green-500"
                }`}
                aria-label="リツイート"
              >
                <div className="rounded-full p-2 group-hover:bg-green-500/10">
                  <Repeat2 className="h-[18px] w-[18px]" />
                </div>
                <span className="text-[13px]">{formatCount(comment.retweets_count)}</span>
              </button>
              {showRetweetMenu && (
                <div
                  data-comment-retweet-menu
                  className="absolute left-0 top-full mt-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap dropdown-menu"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onRetweet(comment.id, comment.isRetweeted || false);
                      setShowRetweetMenu(false);
                    }}
                    className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
                  >
                    <Repeat2 className="h-5 w-5 flex-shrink-0" />
                    {comment.isRetweeted ? "リポストを取り消す" : "リポスト"}
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onLike(comment.id, comment.isLiked || false);
              }}
              className={`group flex items-center transition-colors flex-1 ${
                comment.isLiked ? "text-pink-500" : "text-muted-foreground hover:text-pink-500"
              }`}
              aria-label={comment.isLiked ? "いいねを取り消す" : "いいね"}
              aria-pressed={comment.isLiked || false}
            >
              <div className="rounded-full p-2 group-hover:bg-pink-500/10">
                <Heart className={`h-[18px] w-[18px] ${comment.isLiked ? "fill-pink-500" : ""}`} />
              </div>
              <span className="text-[13px]">{formatCount(comment.likes_count)}</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDislike(comment.id, comment.isDisliked || false);
              }}
              className={`group flex items-center transition-colors flex-1 ${
                comment.isDisliked ? "text-red-500" : "text-muted-foreground hover:text-red-500"
              }`}
              aria-label={comment.isDisliked ? "タタナイを取り消す" : "タタナイ"}
              aria-pressed={comment.isDisliked || false}
            >
              <div className="rounded-full p-2 group-hover:bg-red-500/10">
                <ThumbsDown className={`h-[18px] w-[18px] ${comment.isDisliked ? "fill-red-500" : ""}`} />
              </div>
              <span className="text-[13px]">{formatCount(comment.dislikes_count)}</span>
            </button>

            <button
              type="button"
              onClick={(e) => e.stopPropagation()}
              className="group flex items-center text-muted-foreground hover:text-primary transition-colors flex-1"
              aria-label="表示"
            >
              <div className="rounded-full p-2 group-hover:bg-primary/10">
                <BarChart2 className="h-[18px] w-[18px]" />
              </div>
              <span className="text-[13px]">{formatCount(comment.views_count)}</span>
            </button>

            <div className="flex items-center ml-auto" onClick={(e) => e.stopPropagation()}>
              {onDelete && currentUserId !== null && comment.user_id === currentUserId && (
                <button
                  type="button"
                  onClick={() => onDelete(comment.id)}
                  className="group rounded-full p-2 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors"
                  aria-label="返信を削除"
                  title="返信を削除"
                >
                  <Trash2 className="h-[18px] w-[18px]" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onBookmark(comment.id, comment.isBookmarked || false)}
                className={`group rounded-full p-2 transition-colors ${
                  comment.isBookmarked ? "text-[#1d9bf0]" : "text-muted-foreground hover:text-primary"
                } hover:bg-primary/10`}
                aria-label={comment.isBookmarked ? "ブックマークを解除" : "ブックマーク"}
                aria-pressed={!!comment.isBookmarked}
              >
                <Bookmark className={`h-[18px] w-[18px] ${comment.isBookmarked ? "fill-[#1d9bf0] stroke-[#1d9bf0]" : ""}`} />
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
                  postContent={comment.content}
                  sharePath={`/comment/${comment.id}`}
                  bookmarkFolderEnabled={false}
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
