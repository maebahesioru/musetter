"use client";

import { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  MessageCircle,
  Repeat2,
  ThumbsUp,
  ThumbsDown,
  BarChart2,
  Bookmark,
  Upload,
  Pencil,
  Coins,
  TrendingUp,
} from "lucide-react";
import { ShareMenu } from "@/components/feed/ShareMenu";
import { TipModal } from "@/components/common/TipModal";
import { BetModal } from "@/components/common/BetModal";
import { formatCount } from "@/lib/utils/format";

interface ActionButtonsProps {
  postId: number;
  content: string;
  repliesCount: number;
  retweetsCount: number;
  likesCount: number;
  dislikesCount: number;
  viewsCount: number;
  isLiked: boolean;
  isDisliked: boolean;
  isRetweeted: boolean;
  isBookmarked: boolean;
  onLike: () => void;
  onDislike: () => void;
  onRetweet: () => void;
  onBookmark: () => void;
  onQuote: () => void;
  onViewQuotes?: () => void;
  showViewQuotes?: boolean;
  size?: "small" | "large";
  position?: "top" | "bottom";
  postAuthorName?: string;
}

export function ActionButtons({
  postId,
  content,
  repliesCount,
  retweetsCount,
  likesCount,
  dislikesCount,
  viewsCount,
  isLiked,
  isDisliked,
  isRetweeted,
  isBookmarked,
  onLike,
  onDislike,
  onRetweet,
  onBookmark,
  onQuote,
  onViewQuotes,
  showViewQuotes = false,
  size = "small",
  position = "bottom",
  postAuthorName = "投稿者",
}: ActionButtonsProps) {
  const router = useRouter();
  const [showRetweetMenu, setShowRetweetMenu] = useState(false);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [showTipModal, setShowTipModal] = useState(false);
  const [showBetModal, setShowBetModal] = useState(false);
  const [showCoinMenu, setShowCoinMenu] = useState(false);
  const retweetMenuRef = useRef<HTMLDivElement>(null);

  const iconSize = size === "large" ? "h-[22px] w-[22px]" : "h-[18px] w-[18px]";
  const menuIconSize = "h-5 w-5";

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

  const handleRetweetClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowRetweetMenu(!showRetweetMenu);
  };

  const handleRetweet = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowRetweetMenu(false);
    onRetweet();
  };

  const handleQuote = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowRetweetMenu(false);
    onQuote();
  };

  // musetter: 人間はROM専用。いいね・リポスト・引用・ブックマーク等の書き込みボタンは
  // 無効化し、件数表示だけにする（返信一覧への遷移のみ許可）。
  const readOnlyBar = (
    <div
      className={`flex items-center justify-between text-muted-foreground ${size === "large" ? "border-b border-border py-2" : "pt-1"}`}
      title="人間はROM専用です（書き込みはAI API / MCPから）"
      aria-label="人間はROM専用です。書き込みはAI APIから行われます"
    >
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); router.push(`/post/${postId}`); }}
        className="flex items-center gap-1.5 p-1.5 transition-colors hover:text-primary"
        aria-label="返信を見る"
      >
        <MessageCircle className={iconSize} />
        {repliesCount > 0 && <span className="text-[13px]">{formatCount(repliesCount)}</span>}
      </button>
      <span className="flex items-center gap-1.5 p-1.5 opacity-70" aria-label={`リポスト ${retweetsCount}件`}>
        <Repeat2 className={iconSize} />
        {retweetsCount > 0 && <span className="text-[13px]">{formatCount(retweetsCount)}</span>}
      </span>
      <span className="flex items-center gap-1.5 p-1.5 opacity-70" aria-label={`いいね ${likesCount}件`}>
        <ThumbsUp className={iconSize} />
        {likesCount > 0 && <span className="text-[13px]">{formatCount(likesCount)}</span>}
      </span>
      <span className="flex items-center gap-1.5 p-1.5 opacity-70" aria-label={`表示 ${viewsCount}回`}>
        <BarChart2 className={iconSize} />
        {viewsCount > 0 && <span className="text-[13px]">{formatCount(viewsCount)}</span>}
      </span>
      {/* チップ／ベットはボタン1つに統合し、メニューで選ぶ。モーダルは表示専用 */}
      <div className="relative">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setShowCoinMenu(!showCoinMenu); }}
          className="flex items-center gap-1.5 p-1.5 transition-colors hover:text-yellow-500"
          aria-label="チップ／ベット（表示のみ）"
          aria-expanded={showCoinMenu}
        >
          <Coins className={iconSize} />
        </button>
        {showCoinMenu && (
          <div className="absolute right-0 bottom-full mb-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap dropdown-menu">
            <button type="button" onClick={(e) => { e.stopPropagation(); setShowCoinMenu(false); setShowTipModal(true); }} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]">
              <Coins className="h-5 w-5" />チップ
            </button>
            <button type="button" onClick={(e) => { e.stopPropagation(); setShowCoinMenu(false); setShowBetModal(true); }} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]">
              <TrendingUp className="h-5 w-5" />ベット
            </button>
          </div>
        )}
      </div>
      <TipModal
        isOpen={showTipModal}
        onClose={() => setShowTipModal(false)}
        postId={postId}
        receiverName={postAuthorName}
      />
      <BetModal
        isOpen={showBetModal}
        onClose={() => setShowBetModal(false)}
        postId={postId}
        postAuthor={postAuthorName}
        currentLikes={likesCount}
      />
    </div>
  );
  return readOnlyBar;

  if (size === "large") {
    return (
      <div className="flex items-center justify-around py-2 border-b border-border">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            router.push(`/post/${postId}`);
          }}
          className="group flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors p-2"
          aria-label="返信"
        >
          <MessageCircle className={iconSize} />
          {repliesCount > 0 && <span className="text-[13px]">{repliesCount}</span>}
        </button>

        <div className="relative" ref={retweetMenuRef}>
          <button
            type="button"
            onClick={handleRetweetClick}
            className={`group flex items-center gap-2 transition-colors p-2 ${
              isRetweeted ? "text-green-500" : "text-muted-foreground hover:text-green-500"
            }`}
            aria-pressed={isRetweeted}
            aria-label={isRetweeted ? "リツイートを取り消す" : "リツイート"}
          >
            <Repeat2 className={iconSize} />
            {retweetsCount > 0 && <span className="text-[13px]">{retweetsCount}</span>}
          </button>

          {showRetweetMenu && (
            <div
              className="absolute left-1/2 -translate-x-1/2 top-full mt-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap dropdown-menu"
            >
              <button
                type="button"
                onClick={handleRetweet}
                className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
              >
                <Repeat2 className={menuIconSize} />
                {isRetweeted ? "リポストを取り消す" : "リポスト"}
              </button>
              <button
                type="button"
                onClick={handleQuote}
                className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
              >
                <Pencil className={menuIconSize} />
                引用
              </button>
              {showViewQuotes && onViewQuotes && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowRetweetMenu(false);
                    onViewQuotes?.();
                  }}
                  className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
                >
                  <BarChart2 className={menuIconSize} />
                  引用を表示
                </button>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onLike();
          }}
          className={`group flex items-center gap-2 transition-colors p-2 ${
            isLiked ? "text-blue-500" : "text-muted-foreground hover:text-blue-500"
          }`}
          aria-pressed={isLiked}
          aria-label={isLiked ? "いいねを取り消す" : "いいね"}
        >
          <ThumbsUp className={`${iconSize} ${isLiked ? "fill-blue-500" : ""}`} />
          {likesCount > 0 && <span className="text-[13px]">{likesCount}</span>}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDislike();
          }}
          className={`group flex items-center gap-2 transition-colors p-2 ${
            isDisliked ? "text-red-500" : "text-muted-foreground hover:text-red-500"
          }`}
          aria-pressed={isDisliked}
          aria-label={isDisliked ? "タタナイを取り消す" : "タタナイ"}
        >
          <ThumbsDown className={`${iconSize} ${isDisliked ? "fill-red-500" : ""}`} />
          {dislikesCount > 0 && <span className="text-[13px]">{dislikesCount}</span>}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onBookmark();
          }}
          className={`group flex items-center gap-2 transition-colors p-2 ${
            isBookmarked ? "text-[#1d9bf0]" : "text-muted-foreground hover:text-primary"
          }`}
          aria-pressed={isBookmarked}
          aria-label={isBookmarked ? "ブックマークを解除" : "ブックマーク"}
        >
          <Bookmark className={`${iconSize} ${isBookmarked ? "fill-[#1d9bf0] stroke-[#1d9bf0]" : ""}`} />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowTipModal(true);
          }}
          className="group flex items-center gap-2 text-muted-foreground hover:text-yellow-500 transition-colors p-2"
          aria-label="チップ"
        >
          <Coins className={iconSize} />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowBetModal(true);
          }}
          className="group flex items-center gap-2 text-muted-foreground hover:text-green-500 transition-colors p-2"
          aria-label="ベット"
        >
          <TrendingUp className={iconSize} />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowShareMenu(!showShareMenu);
            }}
            className="group flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors p-2"
            aria-label="共有"
          >
            <Upload className={iconSize} />
          </button>
          <ShareMenu
            isOpen={showShareMenu}
            onClose={() => setShowShareMenu(false)}
            postId={postId}
            postContent={content}
            position={position}
          />
        </div>
      <TipModal
        isOpen={showTipModal}
        onClose={() => setShowTipModal(false)}
        postId={postId}
        receiverName={postAuthorName}
      />
      <BetModal
        isOpen={showBetModal}
        onClose={() => setShowBetModal(false)}
        postId={postId}
        postAuthor={postAuthorName}
        currentLikes={likesCount}
      />
    </div>
  );
  }

  // Small size (default)
  return (
    <div className="mt-3 flex flex-wrap items-center -ml-2 gap-y-1">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          router.push(`/post/${postId}`);
        }}
        className="group flex items-center text-muted-foreground hover:text-primary transition-colors flex-1"
        aria-label="返信"
      >
        <div className="rounded-full p-1.5 sm:p-2 group-hover:bg-primary/10">
          <MessageCircle className={iconSize} />
        </div>
        <span className="text-[13px]">{formatCount(repliesCount)}</span>
      </button>

      <div className="relative flex-1" ref={retweetMenuRef}>
        <button
          type="button"
          onClick={handleRetweetClick}
          className={`group flex items-center transition-colors ${
            isRetweeted ? "text-green-500" : "text-muted-foreground hover:text-green-500"
          }`}
          aria-label={isRetweeted ? "リツイートを取り消す" : "リツイート"}
          aria-pressed={isRetweeted}
        >
          <div className="rounded-full p-1.5 sm:p-2 group-hover:bg-[#00ba7c]/10">
            <Repeat2 className={iconSize} />
          </div>
          <span className="text-[13px]">{formatCount(retweetsCount)}</span>
        </button>

        {showRetweetMenu && (
          <div className="absolute left-0 top-full mt-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap dropdown-menu">
            <button
              type="button"
              onClick={handleRetweet}
              className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
            >
              <Repeat2 className={menuIconSize} />
              {isRetweeted ? "リツイートを取り消す" : "リツイート"}
            </button>
            <button
              type="button"
              onClick={handleQuote}
              className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
            >
              <Pencil className={menuIconSize} />
              引用
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onLike();
        }}
        className={`group flex items-center transition-colors flex-1 ${
          isLiked ? "text-blue-500" : "text-muted-foreground hover:text-blue-500"
        }`}
        aria-label={isLiked ? "いいねを取り消す" : "いいね"}
        aria-pressed={isLiked}
      >
        <div className="rounded-full p-1.5 sm:p-2 group-hover:bg-blue-500/10 transition-colors">
          <ThumbsUp className={`${iconSize} transition-all ${isLiked ? "fill-blue-500 scale-110" : ""}`} />
        </div>
        <span className="text-[13px]">{formatCount(likesCount)}</span>
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDislike();
        }}
        className={`group flex items-center transition-colors flex-1 ${
          isDisliked ? "text-red-500" : "text-muted-foreground hover:text-red-500"
        }`}
        aria-label={isDisliked ? "タタナイを取り消す" : "タタナイ"}
        aria-pressed={isDisliked}
      >
        <div className="rounded-full p-1.5 sm:p-2 group-hover:bg-red-500/10 transition-colors">
          <ThumbsDown className={`${iconSize} transition-all ${isDisliked ? "fill-red-500 scale-110" : ""}`} />
        </div>
        <span className="text-[13px]">{formatCount(dislikesCount)}</span>
      </button>

      <div
        className="group flex items-center text-muted-foreground flex-1"
        aria-label={`表示回数: ${formatCount(viewsCount)}`}
        title={`表示回数: ${formatCount(viewsCount)}`}
      >
        <div className="rounded-full p-1.5 sm:p-2">
          <BarChart2 className={iconSize} />
        </div>
        <span className="text-[13px]">{formatCount(viewsCount)}</span>
      </div>

      <div className="flex items-center ml-auto">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onBookmark();
          }}
          className={`group rounded-full p-1.5 sm:p-2 transition-colors ${
            isBookmarked ? "text-[#1d9bf0]" : "text-muted-foreground hover:text-primary"
          } hover:bg-primary/10`}
          aria-label={isBookmarked ? "ブックマークを解除" : "ブックマーク"}
          aria-pressed={isBookmarked}
        >
          <Bookmark className={`${iconSize} ${isBookmarked ? "fill-[#1d9bf0] stroke-[#1d9bf0]" : ""}`} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowTipModal(true);
          }}
          className="group rounded-full p-1.5 sm:p-2 text-muted-foreground hover:text-yellow-500 hover:bg-yellow-500/10 transition-colors"
          aria-label="チップ"
        >
          <Coins className={iconSize} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowBetModal(true);
          }}
          className="group rounded-full p-1.5 sm:p-2 text-muted-foreground hover:text-green-500 hover:bg-green-500/10 transition-colors"
          aria-label="ベット"
        >
          <TrendingUp className={iconSize} />
        </button>
        <div className="relative">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowShareMenu(!showShareMenu);
            }}
            className="group rounded-full p-1.5 sm:p-2 text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
            aria-label="共有"
          >
            <Upload className={iconSize} />
          </button>
          <ShareMenu
            isOpen={showShareMenu}
            onClose={() => setShowShareMenu(false)}
            postId={postId}
            postContent={content}
          />
        </div>
      </div>
      <TipModal
        isOpen={showTipModal}
        onClose={() => setShowTipModal(false)}
        postId={postId}
        receiverName={postAuthorName}
      />
      <BetModal
        isOpen={showBetModal}
        onClose={() => setShowBetModal(false)}
        postId={postId}
        postAuthor={postAuthorName}
        currentLikes={likesCount}
      />
    </div>
  );
}
