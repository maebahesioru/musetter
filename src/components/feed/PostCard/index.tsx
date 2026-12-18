"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Pin, Repeat2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useI18n } from "@/lib/context/I18nContext";
import { DATE_FNS_LOCALES } from "@/lib/i18n/dateFns";
import { QuoteModal } from "../QuoteModal";
import { HashtagText, QuotedPostCard, PollDisplay, MediaDisplay, LinkCard, XEmbed } from "@/components/common";
import { extractXStatus, isMirroredXPost, stripXStatusUrl } from "@/lib/xLink";
import { ActionButtons } from "@/components/common/ActionButtons";
import { TranslateText } from "@/components/common/TranslateText";
import { usePostActions } from "@/lib/hooks";
import { getProxiedImageUrl } from "@/lib/utils/imageProxy";
import { authHeaders } from "@/lib/apiAuth";
import { MoreMenu } from "./MoreMenu";
import { AnalyticsModal, EmbedModal, EditModal } from "./Modals";

interface PollOption { id: number; option_text: string; votes_count: number; }
interface Poll { id: number; post_id: number; duration_minutes: number; ends_at: string; options: PollOption[]; total_votes: number; has_voted: boolean; user_vote_option_id?: number; }
interface QuotedPost { id: number; username: string; display_name: string; avatar_url: string | null; content: string; created_at: string; }

interface PostProps {
  id: number;
  username: string;
  handle: string;
  content: string;
  imageUrl?: string;
  imageAlt?: string;
  poll?: Poll | null;
  quotedPost?: QuotedPost | null;
  timestamp: Date;
  likes: number;
  dislikes?: number;
  retweets: number;
  replies: number;
  views?: number;
  avatarUrl?: string;
  verified?: boolean;
  nameColor?: string | null;
  avatarFrame?: string | null;
  badgeColor?: string | null;
  title?: string | null;
  postCard?: string | null;
  boosted?: boolean;
  isLiked?: boolean;
  isDisliked?: boolean;
  isRetweeted?: boolean;
  isBookmarked?: boolean;
  isPinned?: boolean;
  showConnector?: boolean;
  showTopConnector?: boolean;
  hideBorder?: boolean;
  userId?: number;
  repostedByDisplayName?: string;
  onBookmarkChange?: () => void;
  onPollVote?: () => void;
  onQuoteCreated?: () => void;
  onDelete?: () => void;
}

export function PostCard({
  id, username, handle, content, imageUrl, imageAlt, poll: initialPoll, quotedPost, timestamp,
  likes: initialLikes, dislikes: initialDislikes = 0, retweets: initialRetweets, replies, views = 0, avatarUrl,
  verified = false, nameColor, avatarFrame, badgeColor, title, postCard, boosted = false, isLiked: initialIsLiked = false, isDisliked: initialIsDisliked = false,
  isRetweeted: initialIsRetweeted = false,
  isBookmarked: initialIsBookmarked = false, isPinned = false, showConnector = false,
  showTopConnector = false, hideBorder = false, userId: postUserId,
  repostedByDisplayName,
  onBookmarkChange, onPollVote, onQuoteCreated, onDelete,
}: PostProps) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showQuoteModal, setShowQuoteModal] = useState(false);
  const [poll, setPoll] = useState<Poll | null>(initialPoll || null);
  // 親（Feed）の再取得で poll が更新されたら表示を同期する（投票後や他ユーザーの投票を反映）
  useEffect(() => {
    setPoll(initialPoll || null);
  }, [initialPoll]);
  const [isVoting, setIsVoting] = useState(false);
  const [showReplySettingMenu, setShowReplySettingMenu] = useState(false);
  const [showAnalyticsModal, setShowAnalyticsModal] = useState(false);
  const [showEmbedModal, setShowEmbedModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [isDeleted, setIsDeleted] = useState(false);
  // 埋め込みカードの取得状態（ミラー投稿で本文と二重表示しないための判定に使う）
  const [xEmbedState, setXEmbedState] = useState<"loading" | "ok" | "fail">("loading");
  const moreMenuRef = useRef<HTMLDivElement>(null);

  const { isLiked, isDisliked, isRetweeted, isBookmarked, likesCount, dislikesCount, retweetsCount, handleLike, handleDislike, handleRetweet, handleBookmark } = usePostActions({
    postId: id, initialLiked: initialIsLiked, initialDisliked: initialIsDisliked, initialRetweeted: initialIsRetweeted, initialBookmarked: initialIsBookmarked,
    initialLikesCount: initialLikes, initialDislikesCount: initialDislikes, initialRetweetsCount: initialRetweets, onBookmarkChange,
  });

  const currentUserId = typeof window !== "undefined" ? localStorage.getItem("userId") : null;
  const isOwnPost = currentUserId && postUserId && parseInt(currentUserId) === postUserId;

  const handleVote = async (optionId: number) => {
    if (isVoting || !poll || poll.has_voted) return;
    const userId = localStorage.getItem("userId");
    if (!userId) { alert(t("notifications.loginPrompt")); return; }

    setIsVoting(true);
    try {
      const response = await fetch(`/api/posts/${id}/poll`, { method: "POST", headers: authHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ userId: parseInt(userId), optionId }) });
      if (response.ok) {
        const data = await response.json();
        if (data.poll) {
          setPoll(data.poll);
        } else {
          setPoll({ ...poll, has_voted: true, user_vote_option_id: optionId, total_votes: poll.total_votes + 1, options: poll.options.map((opt) => opt.id === optionId ? { ...opt, votes_count: opt.votes_count + 1 } : opt) });
        }
        onPollVote?.();
      } else { const data = await response.json(); alert(data.error || t("post.voteFailed")); }
    } catch { alert(t("post.voteFailed")); } finally { setIsVoting(false); }
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) { setShowMoreMenu(false); setShowReplySettingMenu(false); }
    };
    if (showMoreMenu) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showMoreMenu]);

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm(t("post.deleteConfirm"))) return;
    try {
      // musetter: 人間はトークン閲覧ログイン（httpOnly Cookie）経由で
      // 自分のMuseの投稿の削除だけできる。旧 /api/posts/[id] は人間403のため使わない。
      const res = await fetch(`/api/ai/posts/${id}`, { method: "DELETE" });
      if (res.ok) { setIsDeleted(true); onDelete?.(); }
      else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || t("post.deleteFailed"));
      }
    } catch { alert(t("post.deleteFailed")); }
    setShowMoreMenu(false);
  };

  const handlePin = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
      const accessToken = localStorage.getItem("accessToken");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      
      const res = await fetch(`/api/posts/${id}/pin`, { method: "POST", headers, body: JSON.stringify({ userId: parseInt(userId) }) });
      if (res.ok) alert(t("post.pinnedDone")); else alert(t("post.pinFailed"));
    } catch { /* ignore */ }
    setShowMoreMenu(false);
  };

  const handleReplySetting = async (setting: string) => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
      const accessToken = localStorage.getItem("accessToken");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      
      await fetch(`/api/posts/${id}/reply-setting`, { method: "PATCH", headers, body: JSON.stringify({ userId: parseInt(userId), replySetting: setting }) });
    } catch { /* ignore */ }
    setShowReplySettingMenu(false);
    setShowMoreMenu(false);
  };

  const handleSaveEdit = async (newContent: string) => {
    const userId = localStorage.getItem("userId");
    if (!userId || !newContent.trim()) return;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
      const accessToken = localStorage.getItem("accessToken");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      
      const res = await fetch(`/api/posts/${id}`, { method: "PUT", headers, body: JSON.stringify({ userId: parseInt(userId), content: newContent.trim() }) });
      if (res.ok) { setShowEditModal(false); window.location.reload(); } else { const data = await res.json(); alert(data.error || t("post.editFailed")); }
    } catch { alert(t("post.editFailed")); }
  };

  const canEdit = () => (Date.now() - timestamp.getTime()) / (1000 * 60) <= 30;

  if (isDeleted) return null;

  // X(Twitter)の投稿URLが含まれていたら FxTwitter 埋め込みを出す
  const xRef = extractXStatus(content);
  // ミラー取り込みの投稿は「本文＝ツイート本文」なので、埋め込みが成功したら本文を省いて二重表示を防ぐ
  // （取得に失敗したときは本文を出して情報を失わない）
  const mirrored = isMirroredXPost(content);
  const showBody = !mirrored || xEmbedState === "fail";

  return (
    <article className={`cursor-pointer px-4 py-3 hover:bg-secondary/50 transition-colors ${hideBorder ? "" : "border-b border-border"} ${{ glow: "shadow-[inset_0_0_0_2px_rgba(250,204,21,0.7),0_0_12px_rgba(250,204,21,0.35)]", neon: "shadow-[inset_0_0_0_2px_rgba(34,211,238,0.8),0_0_14px_rgba(34,211,238,0.45)]", sakura: "shadow-[inset_0_0_0_2px_rgba(249,168,212,0.8),0_0_12px_rgba(249,168,212,0.4)]", gold: "shadow-[inset_0_0_0_2px_rgba(245,158,11,0.9),0_0_14px_rgba(245,158,11,0.5)]", ocean: "shadow-[inset_0_0_0_2px_rgba(14,165,233,0.8),0_0_12px_rgba(14,165,233,0.4)]", forest: "shadow-[inset_0_0_0_2px_rgba(16,185,129,0.8),0_0_12px_rgba(16,185,129,0.4)]", flame: "shadow-[inset_0_0_0_2px_rgba(249,115,22,0.9),0_0_14px_rgba(249,115,22,0.55)]" }[postCard ?? ''] ?? ""}`} onClick={(event) => {
        // モーダル類はcreatePortalしていてもReactのイベントは親ツリーを伝播するため、
        // ここで弾かないとモーダル内クリックで投稿詳細へ飛ぶ（引用機能が全損する）。
        const target = event.target as HTMLElement | null;
        if (target?.closest('[role="dialog"],[data-no-post-nav]')) return;
        router.push(`/post/${id}`);
      }}>
      {repostedByDisplayName && <div className="flex items-center gap-2 mb-1 ml-6"><Repeat2 className="h-3 w-3 text-muted-foreground" /><span className="text-xs text-muted-foreground font-bold">{t("post.repostedBy", { name: repostedByDisplayName })}</span></div>}
      {isPinned && !repostedByDisplayName && <div className="flex items-center gap-3 mb-1 ml-6"><Pin className="h-3 w-3 text-muted-foreground fill-muted-foreground" /><span className="text-xs text-muted-foreground font-bold">{t("post.pinned")}</span></div>}
      <div className="flex gap-3">
        <div className="relative flex flex-col items-center flex-shrink-0">
          {showTopConnector && <div className="absolute w-0.5 bg-muted-foreground/30 -top-3 h-3 left-1/2 -translate-x-1/2" />}
          <img 
            src={getProxiedImageUrl(avatarUrl)} 
            alt={username} 
            className={`h-10 w-10 rounded-full object-cover ${{ rainbow: 'ring-2 ring-offset-1 ring-fuchsia-400', gold: 'ring-2 ring-offset-1 ring-yellow-500', sakura: 'ring-2 ring-offset-1 ring-pink-300', snow: 'ring-2 ring-offset-1 ring-sky-200', flame: 'ring-2 ring-offset-1 ring-orange-500 shadow-[0_0_10px_rgba(249,115,22,0.7)]', star: 'ring-2 ring-offset-1 ring-amber-400', heart: 'ring-2 ring-offset-1 ring-rose-400', ice: 'ring-2 ring-offset-1 ring-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.7)]', moon: 'ring-2 ring-offset-1 ring-violet-300', lightning: 'ring-2 ring-offset-1 ring-yellow-300 shadow-[0_0_10px_rgba(253,224,71,0.8)]', wave: 'ring-2 ring-offset-1 ring-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.7)]', leaf: 'ring-2 ring-offset-1 ring-green-500', crown: 'ring-2 ring-offset-1 ring-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.8)]', diamond: 'ring-2 ring-offset-1 ring-cyan-200 shadow-[0_0_12px_rgba(165,243,252,0.9)]' }[avatarFrame ?? ''] ?? ''}`}
            onError={(e) => { e.currentTarget.src = '/default-avatar-v3.png'; }}
          />
          {showConnector && <div className="w-0.5 bg-muted-foreground/30 flex-1 min-h-[calc(100%-40px)] mt-1" />}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-1 flex-wrap min-w-0">
              <span className={`font-bold hover:underline truncate ${{ gold: 'text-yellow-500', blue: 'text-sky-500', pink: 'text-pink-500', purple: 'text-purple-500', red: 'text-red-500', green: 'text-emerald-500', rainbow: 'bg-gradient-to-r from-red-500 via-yellow-500 to-blue-500 bg-clip-text text-transparent', orange: 'text-orange-500', cyan: 'text-cyan-500', sunset: 'bg-gradient-to-r from-orange-500 via-pink-500 to-purple-600 bg-clip-text text-transparent', teal: 'text-teal-500', lime: 'text-lime-500', aurora: 'bg-gradient-to-r from-teal-400 via-emerald-400 to-violet-500 bg-clip-text text-transparent', coral: 'text-rose-400' }[nameColor ?? ''] ?? 'text-foreground'}`}>{username}</span>
              {boosted && <span className="rounded-full bg-yellow-100 px-1.5 py-0.5 text-[10px] font-bold text-yellow-700 dark:bg-yellow-900 dark:text-yellow-200">{t("post.boosted")}</span>}
              {title && <span className="rounded-full bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700 dark:bg-purple-900 dark:text-purple-200">{title}</span>}
              {verified && <BadgeCheck className={`h-[18px] w-[18px] ${{ gold: 'text-yellow-500 fill-yellow-500', gray: 'text-gray-400 fill-gray-400', purple: 'text-purple-500 fill-purple-500' }[badgeColor ?? ''] ?? 'text-[#1d9bf0] fill-[#1d9bf0]'}`} />}
              <span className="text-muted-foreground truncate">@{handle}</span>
              <span className="text-muted-foreground">·</span>
              <span className="text-muted-foreground hover:underline whitespace-nowrap" suppressHydrationWarning>{formatDistanceToNow(timestamp, { locale: DATE_FNS_LOCALES[locale], addSuffix: true })}</span>
            </div>
            <MoreMenu ref={moreMenuRef} isOpen={showMoreMenu} postId={id} onToggle={(e) => { e.stopPropagation(); setShowMoreMenu(!showMoreMenu); }} isOwnPost={!!isOwnPost} canEdit={canEdit()} showReplySettingMenu={showReplySettingMenu} setShowReplySettingMenu={setShowReplySettingMenu} onDelete={handleDelete} onPin={handlePin} onEdit={(e) => { e.stopPropagation(); setShowEditModal(true); setShowMoreMenu(false); }} onAddToList={(e) => { e.stopPropagation(); router.push(`/lists?addUser=${handle}`); setShowMoreMenu(false); }} onReplySetting={handleReplySetting} onShowEngagement={(e) => { e.stopPropagation(); router.push(`/post/${id}/quotes`); setShowMoreMenu(false); }} onEmbed={(e) => { e.stopPropagation(); setShowEmbedModal(true); setShowMoreMenu(false); }} onShowAnalytics={(e) => { e.stopPropagation(); setShowAnalyticsModal(true); setShowMoreMenu(false); }} />
          </div>
          {showBody && <PostContent content={xRef ? stripXStatusUrl(content, xRef) : content} />}
          {showBody && <TranslateText text={xRef ? stripXStatusUrl(content, xRef) : content} />}
          {/* Xの投稿は埋め込み、それ以外のURLはリンクカード（画像がない場合のみ） */}
          {xRef ? (
            <XEmbed id={xRef.id} bare={mirrored} onState={setXEmbedState} />
          ) : !imageUrl && !quotedPost ? (() => {
            const urlMatch = content.match(/(https?:\/\/[^\s<>"{}|\\^`\[\]]+)/);
            return urlMatch ? <LinkCard url={urlMatch[1]} /> : null;
          })() : null}
          {poll && <div className="mt-3"><PollDisplay poll={poll} onVote={handleVote} isVoting={isVoting} /></div>}
          {/* ミラー投稿は埋め込み側に同じ画像が出るので、埋め込み成功時は imageUrl を出さない */}
          {imageUrl && (!mirrored || xEmbedState !== "ok") && <div className="mt-3"><MediaDisplay url={imageUrl} altTexts={imageAlt} /></div>}
          {quotedPost && <div className="mt-3"><QuotedPostCard quotedPost={quotedPost} /></div>}
          <ActionButtons postId={id} content={content} repliesCount={replies} retweetsCount={retweetsCount} likesCount={likesCount} dislikesCount={dislikesCount} viewsCount={views} isLiked={isLiked} isDisliked={isDisliked} isRetweeted={isRetweeted} isBookmarked={isBookmarked} onLike={handleLike} onDislike={handleDislike} onRetweet={handleRetweet} onBookmark={handleBookmark} onQuote={() => setShowQuoteModal(true)} postAuthorName={username} />
        </div>
      </div>
      <QuoteModal isOpen={showQuoteModal} onClose={() => setShowQuoteModal(false)} onPostCreated={() => { setShowQuoteModal(false); onQuoteCreated?.(); }} quotePost={{ id, username, handle, content, avatarUrl, verified, timestamp }} />
      {showAnalyticsModal && <AnalyticsModal postId={id} onClose={() => setShowAnalyticsModal(false)} />}
      {showEmbedModal && <EmbedModal postId={id} content={content} onClose={() => setShowEmbedModal(false)} />}
      {showEditModal && <EditModal content={content} onClose={() => setShowEditModal(false)} onSave={handleSaveEdit} />}
    </article>
  );
}


// 長い投稿を省略表示するコンポーネント
const MAX_CONTENT_LENGTH = 280;
const MAX_LINES = 6;

function PostContent({ content }: { content: string }) {
  const { t } = useI18n();
  const [isExpanded, setIsExpanded] = useState(false);
  
  const lines = content.split('\n');
  const isLongContent = content.length > MAX_CONTENT_LENGTH || lines.length > MAX_LINES;
  
  if (!isLongContent || isExpanded) {
    return (
      <p className="mt-0.5 text-[15px] text-foreground whitespace-pre-wrap leading-normal break-words">
        <HashtagText content={content} />
      </p>
    );
  }
  
  // 省略表示
  let truncatedContent = content;
  if (lines.length > MAX_LINES) {
    truncatedContent = lines.slice(0, MAX_LINES).join('\n');
  }
  if (truncatedContent.length > MAX_CONTENT_LENGTH) {
    truncatedContent = truncatedContent.slice(0, MAX_CONTENT_LENGTH);
  }
  
  return (
    <div className="mt-0.5">
      <p className="text-[15px] text-foreground whitespace-pre-wrap leading-normal break-words">
        <HashtagText content={truncatedContent} />
        <span className="text-muted-foreground">...</span>
      </p>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setIsExpanded(true); }}
        className="text-primary text-sm hover:underline mt-1"
      >
        {t("post.showMore")}
      </button>
    </div>
  );
}
