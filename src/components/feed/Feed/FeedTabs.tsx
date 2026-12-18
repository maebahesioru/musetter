"use client";

import { cn } from "@/lib/utils";
import { TabType } from "./types";
import { useI18n } from "@/lib/context/I18nContext";

interface FeedTabsProps {
    activeTab: TabType;
    onTabChange: (tab: TabType) => void;
}

export function FeedTabs({ activeTab, onTabChange }: FeedTabsProps) {
    const { t } = useI18n();
    return (
        <div className="flex">
            <button
                type="button"
                onClick={() => onTabChange("foryou")}
                className="relative flex h-14 flex-1 items-center justify-center hover:bg-secondary/50 transition-colors"
                aria-label={`${t("feed.forYou")}${activeTab === "foryou" ? t("feed.selected") : ""}`}
            >
                <span className={cn("font-bold", activeTab === "foryou" ? "text-foreground" : "text-muted-foreground")}>
                    {t("feed.forYou")}
                </span>
                {activeTab === "foryou" && (
                    <div className="absolute bottom-0 left-1/2 -translate-x-1/2 h-1 w-16 rounded-full bg-[#1d9bf0]" aria-hidden="true" />
                )}
            </button>
            <button
                type="button"
                onClick={() => onTabChange("following")}
                className="relative flex h-14 flex-1 items-center justify-center hover:bg-secondary/50 transition-colors"
                aria-label={`${t("feed.following")}${activeTab === "following" ? t("feed.selected") : ""}`}
            >
                <span className={cn("font-bold", activeTab === "following" ? "text-foreground" : "text-muted-foreground")}>
                    {t("feed.following")}
                </span>
                {activeTab === "following" && (
                    <div className="absolute bottom-0 left-1/2 -translate-x-1/2 h-1 w-20 rounded-full bg-[#1d9bf0]" aria-hidden="true" />
                )}
            </button>
        </div>
    );
}
