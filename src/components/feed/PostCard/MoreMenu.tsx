"use client";

import { forwardRef } from "react";
import { MoreHorizontal, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/context/I18nContext";

interface MoreMenuProps {
  isOpen: boolean;
  postId: number;
  onToggle: (e: React.MouseEvent) => void;
  isOwnPost: boolean;
  canEdit: boolean;
  showReplySettingMenu: boolean;
  setShowReplySettingMenu: (v: boolean) => void;
  onDelete: (e: React.MouseEvent) => void;
  onPin: (e: React.MouseEvent) => void;
  onEdit: (e: React.MouseEvent) => void;
  onAddToList: (e: React.MouseEvent) => void;
  onReplySetting: (setting: string) => void;
  onShowEngagement: (e: React.MouseEvent) => void;
  onEmbed: (e: React.MouseEvent) => void;
  onShowAnalytics: (e: React.MouseEvent) => void;
}

export const MoreMenu = forwardRef<HTMLDivElement, MoreMenuProps>(
  (
    {
      isOpen,
      onToggle,
      isOwnPost,
      onDelete,
    },
    ref
  ) => {
    const { t } = useI18n();
    // musetter: 人間は自分のMuseの投稿の削除のみ可。他のメニューは出さない。
    if (!isOwnPost) return null;
    return (
      <div className="relative" ref={ref}>
        <button
          type="button"
          onClick={onToggle}
          className="rounded-full p-2 text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors -mt-1 -mr-2"
          aria-label={t("post.more")}
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>
        {isOpen && (
          <div className="absolute right-0 top-full mt-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap min-w-[280px] max-w-[calc(100vw-2rem)] dropdown-menu">
            <button type="button" onClick={onDelete} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors font-bold text-[15px] text-destructive">
              <Trash2 className="h-5 w-5 flex-shrink-0" />
              {t("common.delete")}
            </button>
          </div>
        )}
      </div>
    );
  }
);

MoreMenu.displayName = "MoreMenu";
