"use client";

import { useState } from "react";
import { Search, ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const accountSearchItems = [
  { id: "account-info", label: "アカウント情報", href: "/settings/account/info" },
  { id: "account-password", label: "パスワードを変更する", href: "/settings/account/password" },
  { id: "account-download", label: "データのアーカイブをダウンロード", href: "/settings/account/download" },
  { id: "account-deactivate", label: "アカウント削除", href: "/settings/account/deactivate" },
];

const settingsMenu = [
  { id: "account", label: "アカウント", href: "/settings" },
  { id: "security", label: "セキュリティとアカウントアクセス", href: "/settings/security" },
  { id: "privacy", label: "プライバシーと安全", href: "/settings/privacy" },
  { id: "notifications", label: "通知", href: "/settings/notifications" },
  { id: "accessibility", label: "アクセシビリティ、表示、言語", href: "/settings/accessibility" },
  { id: "scheduled", label: "予約投稿", href: "/settings/scheduled" },
  { id: "analytics", label: "アナリティクス", href: "/settings/analytics" },
  { id: "resources", label: "その他のリソース", href: "/settings/resources" },
];

export function SettingsMenu() {
  const pathname = usePathname();
  const [searchQuery, setSearchQuery] = useState("");

  const getActiveMenu = () => {
    if (pathname === "/settings" || pathname.startsWith("/settings/account")) {
      return "account";
    }
    const menu = settingsMenu.find((item) => pathname.startsWith(item.href) && item.href !== "/settings");
    return menu?.id || "account";
  };

  const activeMenu = getActiveMenu();
  const query = searchQuery.trim();
  const visibleMenu = query
    ? [
        ...settingsMenu.filter((item) => item.label.includes(query)),
        ...accountSearchItems.filter((item) => item.label.includes(query)),
      ]
    : settingsMenu;

  return (
    <div className="hidden md:flex w-[350px] lg:w-[450px] border-r border-border flex-col h-screen sticky top-0">
      <div className="bg-background z-10">
        <h1 className="px-4 py-3 text-xl font-bold">設定</h1>

        {/* Search */}
        <div className="px-4 pb-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="検索設定"
              className="w-full rounded-full bg-secondary py-2.5 pl-10 pr-4 text-sm outline-none border border-transparent focus:bg-background focus:border-primary"
            />
          </div>
        </div>
      </div>

      {/* Menu Items */}
      <nav className="flex-1 overflow-y-auto">
        {visibleMenu.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className={`flex items-center justify-between px-4 py-3 hover:bg-secondary/50 transition-colors ${
              activeMenu === item.id ? "bg-secondary/30 border-r-2 border-primary" : ""
            }`}
          >
            <span className={activeMenu === item.id ? "font-bold" : ""}>{item.label}</span>
            <ChevronRight className="h-5 w-5 text-muted-foreground" />
          </Link>
        ))}
        {query && visibleMenu.length === 0 && (
          <p className="px-4 py-6 text-sm text-muted-foreground">該当する設定がありません</p>
        )}
      </nav>
    </div>
  );
}
