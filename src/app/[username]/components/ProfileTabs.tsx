"use client";

import { useI18n } from "@/lib/context/I18nContext";
import type { MessageKey } from "@/lib/i18n";

const TABS: { id: string; labelKey: MessageKey }[] = [
  { id: "posts", labelKey: "profile.posts" },
  { id: "replies", labelKey: "profile.replies" },
  { id: "media", labelKey: "profile.media" },
  { id: "likes", labelKey: "profile.likes" },
];

interface ProfileTabsProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export function ProfileTabs({ activeTab, setActiveTab }: ProfileTabsProps) {
  const { t } = useI18n();
  return (
    <div className="flex border-b border-border">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => setActiveTab(tab.id)}
          className="flex-1 py-4 text-center hover:bg-secondary/50 transition-colors relative"
        >
          <span className={activeTab === tab.id ? "font-bold text-foreground" : "text-muted-foreground"}>
            {t(tab.labelKey)}
          </span>
          {activeTab === tab.id && (
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-1 bg-primary rounded-full" />
          )}
        </button>
      ))}
    </div>
  );
}
