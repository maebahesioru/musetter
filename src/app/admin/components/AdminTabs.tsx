"use client";

import { BarChart2, Flag, Users, FileText, Coins, Megaphone, Mail, Bell, History, Download, FolderOpen, TrendingUp, Activity, Server, Settings } from "lucide-react";

type TabId = "overview" | "reports" | "users" | "coins" | "ads" | "contacts" | "posts" | "settings" | "announcements" | "logs" | "export" | "files" | "analytics" | "api-stats" | "health";

interface AdminTabsProps {
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
}

interface TabItem {
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface TabGroup {
  label: string;
  items: TabItem[];
}

const tabGroups: TabGroup[] = [
  {
    label: "メイン",
    items: [
      { id: "overview", label: "概要", icon: BarChart2 },
      { id: "reports", label: "報告", icon: Flag },
      { id: "users", label: "ユーザー", icon: Users },
      { id: "posts", label: "投稿", icon: FileText },
      { id: "coins", label: "コイン", icon: Coins },
    ],
  },
  {
    label: "コンテンツ",
    items: [
      { id: "ads", label: "広告", icon: Megaphone },
      { id: "contacts", label: "問合せ", icon: Mail },
      { id: "announcements", label: "告知", icon: Bell },
    ],
  },
  {
    label: "システム",
    items: [
      { id: "logs", label: "ログ", icon: History },
      { id: "export", label: "出力", icon: Download },
      { id: "files", label: "ファイル", icon: FolderOpen },
    ],
  },
  {
    label: "監視",
    items: [
      { id: "analytics", label: "分析", icon: TrendingUp },
      { id: "api-stats", label: "API", icon: Activity },
      { id: "health", label: "ヘルス", icon: Server },
    ],
  },
  {
    label: "その他",
    items: [
      { id: "settings", label: "設定", icon: Settings },
    ],
  },
];

export function AdminTabs({ activeTab, setActiveTab }: AdminTabsProps) {
  return (
    <div className="w-48 flex-shrink-0 border-l border-border bg-background/50 h-full overflow-y-auto">
      <div className="p-2 space-y-4">
        {tabGroups.map((group) => (
          <div key={group.label}>
            <div className="px-3 py-1 text-xs text-muted-foreground font-medium uppercase tracking-wider">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full px-3 py-2 flex items-center gap-2 rounded-lg transition-colors text-left text-sm ${
                    activeTab === item.id
                      ? "bg-primary text-primary-foreground font-medium"
                      : "hover:bg-secondary/50 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <item.icon className="h-4 w-4 flex-shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
