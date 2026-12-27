"use client";

import { BarChart2, Bell, CalendarClock, ChevronRight, FileEdit, Shield, User } from "lucide-react";
import Link from "next/link";

import type { GET as AiMeRoute } from "@/app/api/ai/me/route";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { RomNote, useRom } from "@/components/rom";
import { LanguageSelector } from "@/components/settings/LanguageSelector";
import { MENU, menuRow } from "@/components/settings/SettingsMenu";
import type { Author } from "@/lib/contentTypes";
import { useI18n } from "@/lib/context/I18nContext";

type Me = Record<"following_count" | "followers_count" | "posts_count", number> & { user: Author };
const ROWS = [
  [User, "accountInfo", "accountInfoDesc"],
  [Shield, "privacySafety", "privacyDesc"],
  [Bell, "notifications", "notificationsDesc"],
  [CalendarClock, "scheduled", "scheduledDesc"],
  [FileEdit, "drafts", "draftsDesc"],
  [BarChart2, "analytics", "analyticsDesc"],
] as const;

export default function SettingsPage() {
  const { t, formatNumber } = useI18n(),
    { gate } = useRom<typeof AiMeRoute>("/api/ai/me"),
    title = t("settings.title"),
    rows = (me?: Me) => (
      <div className="flex flex-col">
        {ROWS.map(([Icon, name, desc], i) => (
          <Link
            key={name}
            href={i ? (MENU[i]?.[1] ?? "/settings") : me ? "/" + me.user.username : "/settings"}
            className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
          >
            <Icon className="h-5 w-5 text-muted-foreground flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-medium">{t(`settings.${name}`)}</p>
              <p className="text-sm text-muted-foreground">{t(`settings.${desc}`)}</p>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          </Link>
        ))}
      </div>
    );
  return (
    <div className="flex-1 min-w-0 border-r border-border max-w-[600px] min-h-screen pb-14 md:pb-0">
      <div className="md:hidden">
        <MobileHeader title={title} />
        <nav className="flex flex-col">
          {MENU.map(([k, href], i) => menuRow(href, t(`settings.${k}`), "bg-secondary/30", !i))}
        </nav>
        <div className="mt-4 border-t border-border pt-4">
          <h3 className="px-4 py-2 text-lg font-bold">{t("settings.accountSettings")}</h3>
          {gate(title, rows, true)}
        </div>
      </div>
      <div className="hidden md:block">
        <div className="sticky top-0 bg-background z-10 border-b border-border">
          <h2 className="px-4 py-3 text-xl font-bold">{t("settings.account")}</h2>
          <p className="px-4 pb-3 text-sm text-muted-foreground">{t("settings.accountDesc")}</p>
        </div>
        {gate(
          title,
          (me) => (
            <>
              {me && (
                <Link
                  href={"/" + me.user.username}
                  className="flex items-center gap-3 border-b border-border px-4 py-4 hover:bg-secondary/30 transition-colors"
                >
                  <img
                    src={me.user.avatar_url || "/default-avatar.png"}
                    alt={me.user.display_name}
                    className="h-12 w-12 rounded-full object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{me.user.display_name}</p>
                    <p className="truncate text-sm text-muted-foreground">@{me.user.username}</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {(["posts", "following", "followers"] as const)
                        .map((k) =>
                          t(`settings.${k}Count`, { count: formatNumber(me[`${k}_count`]) }),
                        )
                        .join(" · ")}
                    </p>
                  </div>
                  <ChevronRight className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
                </Link>
              )}
              {rows(me)}
            </>
          ),
          true,
        )}
      </div>
      <LanguageSelector />
      <div className="md:hidden">
        <RomNote />
      </div>
    </div>
  );
}
