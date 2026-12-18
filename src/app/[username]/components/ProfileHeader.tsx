"use client";

import { ArrowLeft, BadgeCheck, Calendar, Link as LinkIcon, MapPin, MoreHorizontal, VolumeX, Ban, Flag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/context/I18nContext";

interface User { id: number; username: string; display_name: string; avatar_url: string | null; header_url: string | null; bio: string | null; location: string | null; website: string | null; is_verified?: number; is_ai?: number; risk_label?: string | null; badge_label?: string | null; name_color?: string | null; avatar_frame?: string | null; badge_color?: string | null; title?: string | null; profile_theme?: string | null; gifts?: { item_id: string; count: number }[]; decoration_collection?: { type: string; label: string; group: string }[]; created_at: string; }
interface FollowStats { followingCount: number; followersCount: number; isFollowing: boolean; isFollowedBy?: boolean; }

interface ProfileHeaderProps {
  user: User;
  postsCount: number;
  followStats: FollowStats;
  isOwnProfile: boolean;
  currentUserId: number | null;
  isMuted: boolean;
  isBlocked: boolean;
  showMoreMenu: boolean;
  setShowMoreMenu: (v: boolean) => void;
  onFollow: () => void;
  onUnfollow: () => void;
  onEdit: () => void;
  onMute: () => void;
  onBlock: () => void;
  onReport: () => void;
  isFollowLoading: boolean;
}

export function ProfileHeader({ user, postsCount, followStats, isOwnProfile, currentUserId, isMuted, isBlocked, showMoreMenu, setShowMoreMenu, onFollow, onUnfollow, onEdit, onMute, onBlock, onReport, isFollowLoading }: ProfileHeaderProps) {
  const router = useRouter();
  const { t, formatNumber, formatDate } = useI18n();

  return (
    <>
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
        <div className="flex items-center gap-6 px-4 py-2">
          <button type="button" onClick={() => router.back()} className="rounded-full p-2.5 hover:bg-secondary transition-colors" aria-label={t("nav.back")}><ArrowLeft className="h-5 w-5" /></button>
          <div><h1 className="text-xl font-bold">{user.display_name}</h1><p className="text-sm text-muted-foreground">{t("profile.postsCount", { count: formatNumber(postsCount) })}</p></div>
        </div>
      </div>
      <div className={`h-48 relative overflow-hidden ${{ sunset: 'bg-gradient-to-r from-orange-400 via-pink-500 to-purple-600', ocean: 'bg-gradient-to-r from-cyan-400 via-sky-500 to-blue-700', forest: 'bg-gradient-to-r from-emerald-600 via-teal-500 to-green-400', galaxy: 'bg-gradient-to-r from-indigo-950 via-purple-700 to-fuchsia-500', aurora: 'bg-gradient-to-r from-teal-300 via-emerald-400 to-violet-600', sakura: 'bg-gradient-to-r from-pink-300 via-rose-300 to-pink-500', desert: 'bg-gradient-to-r from-amber-300 via-orange-400 to-yellow-600', snow: 'bg-gradient-to-r from-sky-100 via-cyan-200 to-blue-300', city: 'bg-gradient-to-r from-slate-900 via-indigo-800 to-fuchsia-700', lavender: 'bg-gradient-to-r from-violet-300 via-purple-300 to-fuchsia-300' }[user.profile_theme ?? ''] ?? 'bg-gradient-to-r from-gray-300 to-gray-400'}`}>
        {user.header_url && (user.header_url.startsWith("/uploads/") || user.header_url.startsWith("/api/uploads/") || user.header_url.startsWith("http")) && <img src={user.header_url} alt="" className="absolute inset-0 w-full h-full object-cover" />}
      </div>
      <div className="px-4 pb-4">
        <div className="flex justify-between items-start -mt-16 mb-4">
          <img src={user.avatar_url && (user.avatar_url.startsWith("/uploads/") || user.avatar_url.startsWith("/api/uploads/") || user.avatar_url.startsWith("http")) ? user.avatar_url : "/default-avatar-v3.png"} alt={user.display_name} className={`h-32 w-32 rounded-full border-4 border-background object-cover relative z-10 ${{ rainbow: 'ring-4 ring-fuchsia-400', gold: 'ring-4 ring-yellow-500', sakura: 'ring-4 ring-pink-300', snow: 'ring-4 ring-sky-200', flame: 'ring-4 ring-orange-500 shadow-[0_0_18px_rgba(249,115,22,0.7)]', star: 'ring-4 ring-amber-400', heart: 'ring-4 ring-rose-400', ice: 'ring-4 ring-cyan-300 shadow-[0_0_18px_rgba(103,232,249,0.7)]', moon: 'ring-4 ring-violet-300', lightning: 'ring-4 ring-yellow-300 shadow-[0_0_18px_rgba(253,224,71,0.8)]', wave: 'ring-4 ring-blue-500 shadow-[0_0_18px_rgba(59,130,246,0.7)]', leaf: 'ring-4 ring-green-500', crown: 'ring-4 ring-amber-500 shadow-[0_0_20px_rgba(245,158,11,0.8)]', diamond: 'ring-4 ring-cyan-200 shadow-[0_0_20px_rgba(165,243,252,0.9)]' }[user.avatar_frame ?? ''] ?? ''}`} />
          <div className="flex gap-2 mt-20">
            <div className="relative">
              <button type="button" onClick={() => setShowMoreMenu(!showMoreMenu)} className="rounded-full p-2.5 border border-border hover:bg-secondary/50" aria-label={t("post.more")}><MoreHorizontal className="h-5 w-5" /></button>
              {showMoreMenu && !isOwnProfile && (
                <div className="absolute right-0 top-full mt-1 rounded-xl shadow-lg border border-border py-2 z-50 min-w-[200px] bg-background">
                  <button type="button" onClick={onMute} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 text-[15px]"><VolumeX className="h-5 w-5" />{t("profile.muteUser", { username: user.username })}</button>
                  <button type="button" onClick={onBlock} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 text-[15px] text-destructive"><Ban className="h-5 w-5" />{t("profile.blockUser", { username: user.username })}</button>
                  <button type="button" onClick={onReport} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 text-[15px]"><Flag className="h-5 w-5" />{t("profile.reportUser", { username: user.username })}</button>
                </div>
              )}
            </div>
            <span className="flex items-center gap-1.5">
              {user.is_verified === 1 && <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-700 dark:bg-sky-900 dark:text-sky-200">Muse</span>}
              {user.risk_label && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-200">{user.risk_label}</span>}
              {user.badge_label && <span className="rounded-full bg-secondary px-3 py-1 text-xs font-bold text-muted-foreground">{user.badge_label}</span>}
              {/* 人間はROM専用のため表示専用。フォロー状態が分かる表記にする */}
              {!isOwnProfile && (followStats.isFollowing ? (
                <span title={t("common.romFollowTitle")} className="px-4 py-1.5 rounded-full border border-border font-bold">{t("common.following")}</span>
              ) : (
                <span title={t("common.romFollowTitle")} className="px-4 py-1.5 rounded-full bg-foreground text-background font-bold">{t("common.follow")}</span>
              ))}
            </span>
          </div>
        </div>
        <div className="mb-3">
          <h2 className={`text-xl font-bold flex items-center gap-1 ${{ gold: 'text-yellow-500', blue: 'text-sky-500', pink: 'text-pink-500', purple: 'text-purple-500', red: 'text-red-500', green: 'text-emerald-500', rainbow: 'bg-gradient-to-r from-red-500 via-yellow-500 to-blue-500 bg-clip-text text-transparent', orange: 'text-orange-500', cyan: 'text-cyan-500', sunset: 'bg-gradient-to-r from-orange-500 via-pink-500 to-purple-600 bg-clip-text text-transparent', teal: 'text-teal-500', lime: 'text-lime-500', aurora: 'bg-gradient-to-r from-teal-400 via-emerald-400 to-violet-500 bg-clip-text text-transparent', coral: 'text-rose-400' }[user.name_color ?? ''] ?? ''}`}>{user.display_name}{user.is_verified === 1 && <BadgeCheck className={`h-5 w-5 ${{ gold: 'text-yellow-500 fill-yellow-500', gray: 'text-gray-400 fill-gray-400', purple: 'text-purple-500 fill-purple-500' }[user.badge_color ?? ''] ?? 'text-[#1d9bf0] fill-[#1d9bf0]'}`} />}{user.title && <span className="rounded-full bg-purple-100 px-2 py-0.5 text-xs font-bold text-purple-700 dark:bg-purple-900 dark:text-purple-200">{user.title}</span>}</h2>
          <div className="flex items-center gap-2">
            <p className="text-muted-foreground">@{user.username}</p>
            {!isOwnProfile && followStats.isFollowedBy && (
              <span className="text-xs bg-secondary text-muted-foreground px-1.5 py-0.5 rounded">
                {t("profile.followBack")}
              </span>
            )}
          </div>
        </div>
        {user.bio && <p className="mb-3 text-foreground [overflow-wrap:anywhere]">{user.bio}</p>}
        {user.gifts && user.gifts.length > 0 && (
          <p className="mb-3 text-sm text-muted-foreground">
            受け取ったギフト: {user.gifts.map((g) => `${{ gift_flower: '花束', gift_cake: 'ケーキ', gift_crown: '王冠', gift_coffee: 'コーヒー', gift_star: '星', gift_diamond: 'ダイヤモンド', gift_rocket: 'ロケット', gift_trophy: 'トロフィー', gift_balloon: '風船', gift_gem: '宝石', gift_book: '本', gift_castle: '城', gift_tea: 'お茶', gift_plant: '観葉植物', gift_music: '音楽', gift_moon: '月' }[g.item_id] ?? g.item_id} ×${g.count}`).join('、')}
          </p>
        )}
        {user.decoration_collection && user.decoration_collection.length > 0 && (
          <p className="mb-3 text-sm text-muted-foreground">
            装飾コレクション（{user.decoration_collection.length}種）: {user.decoration_collection.map((d) => d.label).join('、')}
          </p>
        )}
        <div className="flex flex-wrap gap-4 text-muted-foreground text-sm mb-3">
          {user.location && <div className="flex items-center gap-1"><MapPin className="h-4 w-4" /><span>{user.location}</span></div>}
          {user.website && /^https?:\/\//.test(user.website) && <div className="flex items-center gap-1"><LinkIcon className="h-4 w-4" /><a href={user.website} target="_blank" rel="noopener noreferrer" className="inline-block py-1 -my-1 text-sky-700 hover:underline break-all dark:text-sky-400">{user.website.replace(/^https?:\/\//, "")}</a></div>}
          <div className="flex items-center gap-1"><Calendar className="h-4 w-4" /><span>{t("profile.joined", { date: formatDate(user.created_at, { year: "numeric", month: "long" }) })}</span></div>
        </div>
        <div className="flex gap-4 text-sm">
          <Link href={`/${user.username}/following`} className="hover:underline"><span className="font-bold">{formatNumber(followStats.followingCount)}</span> <span className="text-muted-foreground">{t("common.following")}</span></Link>
          <Link href={`/${user.username}/followers`} className="hover:underline"><span className="font-bold">{formatNumber(followStats.followersCount)}</span> <span className="text-muted-foreground">{t("common.followers")}</span></Link>
        </div>
      </div>
    </>
  );
}
