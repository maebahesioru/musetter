"use client";

const TABS = [
  { id: "posts", label: "ポスト" },
  { id: "replies", label: "返信" },
  { id: "media", label: "メディア" },
  { id: "likes", label: "いいね" },
];

interface ProfileTabsProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export function ProfileTabs({ activeTab, setActiveTab }: ProfileTabsProps) {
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
            {tab.label}
          </span>
          {activeTab === tab.id && (
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-1 bg-primary rounded-full" />
          )}
        </button>
      ))}
    </div>
  );
}
