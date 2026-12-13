"use client";

import { X } from "lucide-react";

interface MediaPreviewProps {
  previews: string[];
  types: ("image" | "video" | "audio" | "gif")[];
  files: File[];
  getAlt: (index: number) => string;
  onRemove: (index: number) => void;
  onEditAlt: (index: number) => void;
}

export function MediaPreview({ previews, types, files, getAlt, onRemove, onEditAlt }: MediaPreviewProps) {
  if (previews.length === 0) return null;

  return (
    <div className={`mt-2 grid gap-2 ${previews.length === 1 ? "" : "grid-cols-2"}`}>
      {previews.map((preview, index) => {
        const type = types[index];
        const hasAlt = getAlt(index).length > 0;
        return (
          <div key={index} className={`relative ${previews.length === 3 && index === 0 ? "row-span-2" : ""}`}>
            {type === "image" || type === "gif" ? (
              <>
                <img src={preview} alt={getAlt(index) || `プレビュー ${index + 1}`} className="w-full h-full object-cover rounded-xl max-h-80" />
                <button
                  type="button"
                  onClick={() => onEditAlt(index)}
                  className={`absolute bottom-2 left-2 px-2 py-1 rounded text-xs font-bold ${hasAlt ? "bg-primary text-white" : "bg-black/70 text-white hover:bg-black/90"}`}
                >
                  {hasAlt ? "ALT" : "+ ALT"}
                </button>
              </>
            ) : type === "video" ? (
              <video src={preview} controls className="w-full rounded-xl max-h-80" />
            ) : type === "audio" ? (
              <div className="rounded-xl border border-border p-4 bg-secondary">
                <div className="flex items-center gap-3 mb-2">
                  <div className="flex-shrink-0 w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                    <svg className="w-5 h-5 text-primary" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M18 3a1 1 0 00-1.196-.98l-10 2A1 1 0 006 5v9.114A4.369 4.369 0 005 14c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V7.82l8-1.6v5.894A4.37 4.37 0 0015 12c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V3z" />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">音声ファイル</p>
                    <p className="text-xs text-muted-foreground">{files[index]?.name}</p>
                  </div>
                </div>
                <audio src={preview} controls className="w-full" />
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => onRemove(index)}
              className={`absolute ${type === "audio" ? "top-4 right-4" : "top-2 right-2"} rounded-full bg-black/70 p-1 text-white hover:bg-black/90`}
              aria-label="メディアを削除"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
