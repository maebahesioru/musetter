"use client";

import { FileText, Trash2 } from "lucide-react";
import { parseDbDate } from "@/lib/utils/date";

interface Draft { id: number; content: string; image_url: string | null; created_at: string; }

interface DraftsDropdownProps {
  show: boolean;
  setShow: (show: boolean) => void;
  drafts: Draft[];
  content: string;
  isSaving: boolean;
  onSave: () => void;
  onLoad: (draft: Draft) => void;
  onDelete: (id: number) => void;
}

export function DraftsDropdown({ show, setShow, drafts, content, isSaving, onSave, onLoad, onDelete }: DraftsDropdownProps) {
  return (
    <div className="relative">
      <button type="button" onClick={() => setShow(!show)} className={`rounded-full p-2 hover:bg-primary/10 transition-colors ${show ? "bg-primary/10" : ""}`} aria-label="下書き">
        <FileText className="h-5 w-5" />
      </button>
      {show && (
        <div className="absolute left-0 top-full mt-2 w-72 rounded-xl border border-border bg-white dark:bg-[#16181c] shadow-lg z-50">
          <div className="p-3 border-b border-border flex items-center justify-between">
            <span className="font-bold">下書き</span>
            <button type="button" onClick={onSave} disabled={!content.trim() || isSaving} className="text-sm text-primary hover:underline disabled:opacity-50">
              {isSaving ? "保存中..." : "現在の内容を保存"}
            </button>
          </div>
          <div className="max-h-60 overflow-y-auto">
            {drafts.length === 0 ? (
              <div className="p-4 text-center text-muted-foreground text-sm">下書きはありません</div>
            ) : (
              drafts.map((draft) => (
                <div key={draft.id} className="p-3 border-b border-border hover:bg-secondary/50 cursor-pointer flex items-start gap-2">
                  <div className="flex-1 min-w-0" onClick={() => onLoad(draft)}>
                    <p className="text-sm line-clamp-2">{draft.content}</p>
                    <p className="text-xs text-muted-foreground mt-1">{parseDbDate(draft.created_at).toLocaleDateString("ja-JP")}</p>
                  </div>
                  <button type="button" onClick={(e) => { e.stopPropagation(); onDelete(draft.id); }} className="text-muted-foreground hover:text-destructive p-1" aria-label="下書きを削除">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
