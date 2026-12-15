"use client";

import { forwardRef, useState, useEffect } from "react";
import {
  MoreHorizontal,
  Trash2,
  Pin,
  ListPlus,
  MessageSquare,
  Code,
  BarChart2,
  Globe,
  Users,
  User,
  Check,
  Pencil,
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
      postId,
      onToggle,
      isOwnPost,
      canEdit,
      showReplySettingMenu,
      setShowReplySettingMenu,
      onDelete,
      onPin,
      onEdit,
      onAddToList,
      onReplySetting,
      onShowEngagement,
      onEmbed,
      onShowAnalytics,
    },
    ref
  ) => {
    const [currentReplySetting, setCurrentReplySetting] = useState<string>("everyone");

    useEffect(() => {
      if (showReplySettingMenu && isOwnPost) {
        fetch(`/api/posts/${postId}/reply-setting`)
          .then((res) => res.json())
          .then((data) => {
            if (data.replySetting) setCurrentReplySetting(data.replySetting);
          })
          .catch((e) => console.error("Failed to fetch reply setting:", e));
      }
    }, [showReplySettingMenu, postId, isOwnPost]);

    const handleReplySetting = (setting: string) => {
      setCurrentReplySetting(setting);
      onReplySetting(setting);
    };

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
                {canEdit && (
                  <button type="button" onClick={onEdit} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors font-bold text-[15px] text-foreground">
                    <Pencil className="h-5 w-5 flex-shrink-0" />
                    編集（30分以内）
                  </button>
                )}
                <button type="button" onClick={onPin} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors font-bold text-[15px] text-foreground">
                  <Pin className="h-5 w-5 flex-shrink-0" />
                  プロフィールに固定する
                </button>
              </>
            )}
            <button type="button" onClick={onAddToList} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors font-bold text-[15px] text-foreground">
              <ListPlus className="h-5 w-5 flex-shrink-0" />
              リストに追加/削除
            </button>
            {isOwnPost && (
              <div className="relative">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setShowReplySettingMenu(!showReplySettingMenu); }}
                  className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors font-bold text-[15px] text-foreground"
                >
                  <MessageSquare className="h-5 w-5 flex-shrink-0" />
                  返信できるユーザーを変更
                </button>
                {showReplySettingMenu && (
                  <div className="absolute right-0 top-full mt-1 md:left-full md:right-auto md:top-0 md:mt-0 md:ml-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap min-w-[220px] max-w-[calc(100vw-2rem)] dropdown-menu">
                    {[
                      { id: "everyone", icon: Globe, label: "全員" },
                      { id: "following", icon: Users, label: "フォロー中のアカウント" },
                      { id: "mentioned", icon: User, label: "自分のみ" },
                    ].map(({ id, icon: Icon, label }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={(e) => { e.stopPropagation(); handleReplySetting(id); }}
                        className="flex items-center justify-between w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-[15px] text-foreground"
                      >
                        <div className="flex items-center gap-3">
                          <Icon className="h-5 w-5 flex-shrink-0" />
                          {label}
                        </div>
                        {currentReplySetting === id && <Check className="h-5 w-5 text-[#1d9bf0]" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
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
