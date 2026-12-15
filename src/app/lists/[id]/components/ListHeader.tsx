"use client";

import { ArrowLeft, MoreHorizontal, Lock, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";

interface List { id: number; name: string; is_private: boolean; username: string; is_owner: boolean; }

interface ListHeaderProps {
  list: List;
  showMoreMenu: boolean;
  setShowMoreMenu: (v: boolean) => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onShare: () => void;
}

export function ListHeader({ list, showMoreMenu, setShowMoreMenu, onEdit, onDelete, onShare }: ListHeaderProps) {
  const router = useRouter();

  return (
    <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
      <div className="flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => router.back()} className="rounded-full p-2.5 hover:bg-secondary transition-colors" aria-label="戻る"><ArrowLeft className="h-5 w-5" /></button>
          <div>
            <div className="flex items-center gap-1">
              <h1 className="text-xl font-bold">{list.name}</h1>
              {list.is_private && <Lock className="h-4 w-4 text-muted-foreground" />}
            </div>
            <p className="text-sm text-muted-foreground">@{list.username}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onShare} className="rounded-full p-2.5 hover:bg-secondary transition-colors" aria-label="共有">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" /></svg>
          </button>
          {list.is_owner && onEdit && onDelete && (
            <div className="relative">
              <button type="button" onClick={() => setShowMoreMenu(!showMoreMenu)} className="rounded-full p-2.5 hover:bg-secondary transition-colors" aria-label="その他"><MoreHorizontal className="h-5 w-5" /></button>
              {showMoreMenu && (
                <div className="absolute right-0 top-full mt-1 rounded-xl shadow-lg border border-border py-2 z-50 min-w-[200px] bg-background">
                  <button type="button" onClick={onEdit} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 text-[15px]"><Pencil className="h-5 w-5" />リストを編集</button>
                  <button type="button" onClick={onDelete} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 text-[15px] text-destructive"><Trash2 className="h-5 w-5" />リストを削除</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
