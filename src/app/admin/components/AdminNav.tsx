"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { BarChart2, Flag, Users, FileText, Coins, Megaphone, Mail, Bell, History, Download, FolderOpen, TrendingUp, Activity, Server, Settings } from "lucide-react";

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  href: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const navGroups: NavGroup[] = [
  {
    label: "メイン",
    items: [
      { id: "overview", label: "概要", icon: BarChart2, href: "/admin/overview" },
      { id: "reports", label: "報告", icon: Flag, href: "/admin/reports" },
      { id: "users", label: "ユーザー", icon: Users, href: "/admin/users" },
      { id: "posts", label: "投稿", icon: FileText, href: "/admin/posts" },
      { id: "coins", label: "コイン", icon: Coins, href: "/admin/coins" },
    ],
  },
  {
    label: "コンテンツ",
    items: [
      { id: "ads", label: "広告", icon: Megaphone, href: "/admin/ads" },
      { id: "contacts", label: "問合せ", icon: Mail, href: "/admin/contacts" },
      { id: "announcements", label: "告知", icon: Bell, href: "/admin/announcements" },
    ],
  },
  {
    label: "システム",
    items: [
      { id: "logs", label: "ログ", icon: History, href: "/admin/logs" },
      { id: "export", label: "出力", icon: Download, href: "/admin/export" },
      { id: "files", label: "ファイル", icon: FolderOpen, href: "/admin/files" },
    ],
  },
  {
    label: "監視",
    items: [
      { id: "analytics", label: "分析", icon: TrendingUp, href: "/admin/analytics" },
      { id: "api-stats", label: "API", icon: Activity, href: "/admin/api-stats" },
      { id: "health", label: "ヘルス", icon: Server, href: "/admin/health" },
    ],
  },
  {
    label: "その他",
    items: [
      { id: "settings", label: "設定", icon: Settings, href: "/admin/settings" },
    ],
  },
];

export function AdminNav() {
  const pathname = usePathname();

  return (
    <div className="w-48 flex-shrink-0 border-l border-border bg-background/50 h-full overflow-y-auto">
      <div className="p-2 space-y-4">
        {navGroups.map((group) => (
          <div key={group.label}>
            <div className="px-3 py-1 text-xs text-muted-foreground font-medium uppercase tracking-wider">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    className={`w-full px-3 py-2 flex items-center gap-2 rounded-lg transition-colors text-left text-sm ${
                      isActive
                        ? "bg-primary text-primary-foreground font-medium"
                        : "hover:bg-secondary/50 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <item.icon className="h-4 w-4 flex-shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
