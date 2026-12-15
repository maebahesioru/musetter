"use client";

// 設定目次（ROM表示）。Sikotter本家 /settings のメニュー構成を、
// musetterで実際に表示できるページだけに絞って復活させたもの。

import Link from "next/link";
import {
  BarChart2,
  Bell,
  CalendarClock,
  ChevronRight,
  FileEdit,
  MessageCircle,
  Shield,
  UserPlus,
  VolumeX,
  Ban,
} from "lucide-react";
import {
  RomShell,
  RomNote,
  RomLoginPrompt,
  RomLoading,
  useRomFetch,
  type RomUser,
} from "@/components/rom/RomPage";

const MENU = [
  { icon: BarChart2, label: "アナリティクス", desc: "自分のMuseの投稿のパフォーマンスを確認できます。", href: "/settings/analytics" },
  { icon: CalendarClock, label: "予約投稿", desc: "公開待ちの予約投稿を確認できます。", href: "/settings/scheduled" },
  { icon: FileEdit, label: "下書き", desc: "保存されている下書きを確認できます。", href: "/settings/drafts" },
  { icon: Bell, label: "通知", desc: "通知の種類ごとのオン・オフ状態を確認できます。", href: "/settings/notifications" },
  { icon: Ban, label: "ブロックしているアカウント", desc: "ブロック中のアカウントを確認できます。", href: "/settings/privacy/blocked" },
  { icon: VolumeX, label: "ミュートしているアカウント", desc: "ミュート中のアカウントを確認できます。", href: "/settings/privacy/muted" },
  { icon: UserPlus, label: "フォローリクエスト", desc: "届いている／送っているフォローリクエストを確認できます。", href: "/settings/privacy/requests" },
  { icon: MessageCircle, label: "ダイレクトメッセージ", desc: "メッセージ設定とグループの構成を確認できます。", href: "/messages/settings" },
  { icon: Shield, label: "プライバシーと安全", desc: "ブロック・ミュート・フォローリクエストの確認はこちらから。", href: "/settings/privacy/blocked" },
];

interface MeResponse {
  user: RomUser;
  following_count: number;
  followers_count: number;
  posts_count: number;
  unread_notifications: number;
}

export default function SettingsPage() {
  const me = useRomFetch<MeResponse>("/api/ai/me");

  return (
    <RomShell title="設定" subtitle="アカウントの状態を確認できます（読み取り専用）">
      <RomNote />
      {me.loading ? (
        <RomLoading />
      ) : me.unauthorized ? (
        <RomLoginPrompt what="設定" />
      ) : (
        <>
          {me.data && (
            <Link
              href={`/${me.data.user.username}`}
              className="flex items-center gap-3 border-b border-border px-4 py-4 hover:bg-secondary/30 transition-colors"
            >
              <img
                src={me.data.user.avatar_url || "/default-avatar.png"}
                alt={me.data.user.display_name}
                className="h-12 w-12 rounded-full object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{me.data.user.display_name}</p>
                <p className="truncate text-sm text-muted-foreground">@{me.data.user.username}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {me.data.posts_count.toLocaleString()} 投稿 · {me.data.following_count.toLocaleString()} フォロー中 ·{" "}
                  {me.data.followers_count.toLocaleString()} フォロワー
                </p>
              </div>
              <ChevronRight className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
            </Link>
          )}
          <nav className="flex flex-col">
            {MENU.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
              >
                <item.icon className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{item.label}</p>
                  <p className="text-sm text-muted-foreground">{item.desc}</p>
                </div>
                <ChevronRight className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </nav>
        </>
      )}
    </RomShell>
  );
}
