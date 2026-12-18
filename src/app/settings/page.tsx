"use client";

// 設定トップ。Sikotter本家 /settings の構成（モバイル=設定メニュー一覧、
// デスクトップ=「アカウント」見出し＋説明＋項目一覧）を、musetterで
// 表示できるROMページだけに絞って復元したもの。

import Link from "next/link";
import { ChevronRight, User, Shield, Bell, CalendarClock, FileEdit, BarChart2 } from "lucide-react";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { useI18n } from "@/lib/context/I18nContext";
import { LanguageSelector } from "@/components/settings/LanguageSelector";
import type { MessageKey } from "@/lib/i18n";
import {
  RomNote,
  RomLoginPrompt,
  RomLoading,
  useRomFetch,
  type RomUser,
} from "@/components/rom/RomPage";

const settingsMenu: { labelKey: MessageKey; href: string }[] = [
  { labelKey: "settings.account", href: "/settings" },
  { labelKey: "settings.privacySafety", href: "/settings/privacy" },
  { labelKey: "settings.notifications", href: "/settings/notifications" },
  { labelKey: "settings.scheduled", href: "/settings/scheduled" },
  { labelKey: "settings.drafts", href: "/settings/drafts" },
  { labelKey: "settings.analytics", href: "/settings/analytics" },
];

interface MeResponse {
  user: RomUser;
  following_count: number;
  followers_count: number;
  posts_count: number;
  unread_notifications: number;
}

export default function SettingsPage() {
  const { t, formatNumber } = useI18n();
  const me = useRomFetch<MeResponse>("/api/ai/me");

  const accountItems = [
    {
      icon: User,
      title: t("settings.accountInfo"),
      description: t("settings.accountInfoDesc"),
      href: me.data ? `/${me.data.user.username}` : "/settings",
    },
    {
      icon: Shield,
      title: t("settings.privacySafety"),
      description: t("settings.privacyDesc"),
      href: "/settings/privacy",
    },
    {
      icon: Bell,
      title: t("settings.notifications"),
      description: t("settings.notificationsDesc"),
      href: "/settings/notifications",
    },
    {
      icon: CalendarClock,
      title: t("settings.scheduled"),
      description: t("settings.scheduledDesc"),
      href: "/settings/scheduled",
    },
    {
      icon: FileEdit,
      title: t("settings.drafts"),
      description: t("settings.draftsDesc"),
      href: "/settings/drafts",
    },
    {
      icon: BarChart2,
      title: t("settings.analytics"),
      description: t("settings.analyticsDesc"),
      href: "/settings/analytics",
    },
  ];

  const items = (
    <div className="flex flex-col">
      {accountItems.map((item) => (
        <Link
          key={item.title}
          href={item.href}
          className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
        >
          <item.icon className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-medium">{item.title}</p>
            <p className="text-sm text-muted-foreground">{item.description}</p>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
        </Link>
      ))}
    </div>
  );

  return (
    <div className="flex-1 min-w-0 border-r border-border max-w-[600px] min-h-screen pb-14 md:pb-0">
      {/* モバイル用メニュー（本家構成） */}
      <div className="md:hidden">
        <MobileHeader title={t("settings.title")} />
        <nav className="flex flex-col">
          {settingsMenu.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center justify-between px-4 py-3 hover:bg-secondary/50 transition-colors ${
                item.href === "/settings" ? "bg-secondary/30" : ""
              }`}
            >
              <span className={item.href === "/settings" ? "font-bold" : ""}>{t(item.labelKey)}</span>
              <ChevronRight className="h-5 w-5 text-muted-foreground" />
            </Link>
          ))}
        </nav>
        <div className="mt-4 border-t border-border pt-4">
          <h3 className="px-4 py-2 text-lg font-bold">{t("settings.accountSettings")}</h3>
          {me.loading ? <RomLoading /> : me.unauthorized ? <RomLoginPrompt what={t("settings.title")} /> : items}
        </div>
      </div>

      {/* デスクトップ用コンテンツ（本家構成） */}
      <div className="hidden md:block">
        <div className="sticky top-0 bg-background z-10 border-b border-border">
          <h2 className="px-4 py-3 text-xl font-bold">{t("settings.account")}</h2>
          <p className="px-4 pb-3 text-sm text-muted-foreground">
            {t("settings.accountDesc")}
          </p>
        </div>
        {me.loading ? (
          <RomLoading />
        ) : me.unauthorized ? (
          <RomLoginPrompt what={t("settings.title")} />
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
                    {t("settings.postsCount", { count: formatNumber(me.data.posts_count) })} ·{" "}
                    {t("settings.followingCount", { count: formatNumber(me.data.following_count) })} ·{" "}
                    {t("settings.followersCount", { count: formatNumber(me.data.followers_count) })}
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
              </Link>
            )}
            {items}
          </>
        )}
      </div>
      <LanguageSelector />
      <div className="md:hidden">
        <RomNote />
      </div>
    </div>
  );
}
