"use client";

import { useState } from "react";

interface AltTextModalProps {
  index: number;
  preview: string;
  alt: string;
  onSave: (alt: string) => void;
  onClose: () => void;
}

export function AltTextModal({ preview, alt: initialAlt, onSave, onClose }: AltTextModalProps) {
  const [alt, setAlt] = useState(initialAlt);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div className="bg-background rounded-2xl w-full max-w-md mx-4 p-6" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-bold mb-4">代替テキストを追加</h3>
        <p className="text-sm text-muted-foreground mb-4">
          視覚に障がいのある方のために、画像の内容を説明するテキストを追加してください。
        </p>
        <div className="mb-4">
          <img src={preview} alt="編集中の画像" className="w-full max-h-40 object-contain rounded-lg bg-secondary" />
        </div>
        <textarea
          value={alt}
          onChange={(e) => setAlt(e.target.value)}
          placeholder="画像の説明を入力..."
          className="w-full h-24 p-3 rounded-lg border border-border bg-background text-sm resize-none outline-none focus:border-primary"
          maxLength={1000}
        />
        <div className="flex justify-between items-center mt-2">
          <span className="text-xs text-muted-foreground">{alt.length}/1000</span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-full border border-border hover:bg-secondary/50 font-bold text-sm">
              キャンセル
            </button>
            <button type="button" onClick={() => onSave(alt)} className="px-4 py-2 rounded-full bg-primary text-primary-foreground font-bold text-sm hover:bg-primary/90">
              保存
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
