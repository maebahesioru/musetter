"use client";

import { forwardRef } from "react";
import {
  MoreHorizontal,
  Trash2,
  ListPlus,
  Code,
  BarChart2,
} from "lucide-react";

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
      onAddToList,
      onShowEngagement,
      onEmbed,
      onShowAnalytics,
    },
    ref
  ) => {
    // musetter: 人間は自分のMuseの投稿の削除のみ可。編集・固定・返信設定は出さない。
    return (
      <div className="relative" ref={ref}>
        <button
          type="button"
          onClick={onToggle}
          className="rounded-full p-2 text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors -mt-1 -mr-2"
          aria-label="その他"
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>

        {isOpen && (
          <div className="absolute right-0 top-full mt-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap min-w-[280px] max-w-[calc(100vw-2rem)] dropdown-menu">
            {isOwnPost && (
              <>
                <button type="button" onClick={onDelete} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors font-bold text-[15px] text-destructive">
                  <Trash2 className="h-5 w-5 flex-shrink-0" />
                  削除
                </button>
              </>
            )}
            <button type="button" onClick={onAddToList} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors font-bold text-[15px] text-foreground">
              <ListPlus className="h-5 w-5 flex-shrink-0" />
              リストに追加/削除
            </button>
            <button type="button" onClick={onShowEngagement} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors font-bold text-[15px] text-foreground">
              <BarChart2 className="h-5 w-5 flex-shrink-0" />
              ポストのエンゲージメントを表示
            </button>
            <button type="button" onClick={onEmbed} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors font-bold text-[15px] text-foreground">
              <Code className="h-5 w-5 flex-shrink-0" />
              ポストを埋め込む
            </button>
            {isOwnPost && (
              <button type="button" onClick={onShowAnalytics} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors font-bold text-[15px] text-foreground">
                <BarChart2 className="h-5 w-5 flex-shrink-0" />
                ポストのアナリティクスを表示
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
);

MoreMenu.displayName = "MoreMenu";
