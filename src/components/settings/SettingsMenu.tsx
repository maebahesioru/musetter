"use client";

// Sikotter本家 src/components/settings/SettingsMenu.tsx の構成を復元したもの。
// musetterで表示できるページだけに絞り、人間ROMのため書き込み導線は持たない。

import { useState } from "react";
import { Search, ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/context/I18nContext";
import type { MessageKey } from "@/lib/i18n";

const settingsMenu = [
  { id: "account", labelKey: "settings.account" as MessageKey, href: "/settings" },
  { id: "privacy", labelKey: "settings.privacySafety" as MessageKey, href: "/settings/privacy" },
  { id: "notifications", labelKey: "settings.notifications" as MessageKey, href: "/settings/notifications" },
  { id: "scheduled", labelKey: "settings.scheduled" as MessageKey, href: "/settings/scheduled" },
  { id: "drafts", labelKey: "settings.drafts" as MessageKey, href: "/settings/drafts" },
  { id: "analytics", labelKey: "settings.analytics" as MessageKey, href: "/settings/analytics" },
];

export function SettingsMenu() {
  const { t } = useI18n();
  const pathname = usePathname();
  const [searchQuery, setSearchQuery] = useState("");

  const getActiveMenu = () => {
    if (pathname === "/settings") return "account";
    const menu = settingsMenu.find(
      (item) => item.href !== "/settings" && pathname.startsWith(item.href)
    );
    return menu?.id || "account";
  };

  const activeMenu = getActiveMenu();
  const query = searchQuery.trim();
  const visibleMenu = query
    ? settingsMenu.filter((item) => t(item.labelKey).includes(query))
    : settingsMenu;

  return (
    <div className="hidden md:flex w-[350px] lg:w-[450px] border-r border-border flex-col h-screen sticky top-0">
      <div className="bg-background z-10">
        <h1 className="px-4 py-3 text-xl font-bold">{t("settings.title")}</h1>
        <div className="px-4 pb-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("settings.searchSettings")}
              className="w-full rounded-full bg-secondary py-2.5 pl-10 pr-4 text-sm outline-none border border-transparent focus:bg-background focus:border-primary"
            />
          </div>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto">
        {visibleMenu.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className={`flex items-center justify-between px-4 py-3 hover:bg-secondary/50 transition-colors ${
              activeMenu === item.id ? "bg-secondary/30 border-r-2 border-primary" : ""
            }`}
          >
            <span className={activeMenu === item.id ? "font-bold" : ""}>{t(item.labelKey)}</span>
            <ChevronRight className="h-5 w-5 text-muted-foreground" />
          </Link>
        ))}
        {query && visibleMenu.length === 0 && (
          <p className="px-4 py-6 text-sm text-muted-foreground">{t("settings.noResults")}</p>
        )}
      </nav>
    </div>
  );
}
