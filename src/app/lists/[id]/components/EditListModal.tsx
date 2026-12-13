"use client";

import { useState } from "react";

interface EditListModalProps {
  name: string;
  description: string;
  isPrivate: boolean;
  coverPreview: string | null;
  onSave: (name: string, description: string, isPrivate: boolean, coverImage: File | null) => void;
  onClose: () => void;
}

export function EditListModal({ name: initialName, description: initialDesc, isPrivate: initialPrivate, coverPreview: initialCover, onSave, onClose }: EditListModalProps) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDesc);
  const [isPrivate, setIsPrivate] = useState(initialPrivate);
  const [coverImage, setCoverImage] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(initialCover);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-background rounded-2xl w-full max-w-md mx-4 overflow-hidden max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div className="flex items-center gap-4">
            <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="閉じる">✕</button>
            <h2 className="font-bold text-lg">リストを編集</h2>
          </div>
          <button type="button" onClick={() => onSave(name, description, isPrivate, coverImage)} disabled={!name.trim()} className="rounded-full bg-foreground px-4 py-1.5 text-sm font-bold text-background hover:bg-foreground/90 disabled:opacity-50">保存</button>
        </div>
        <div className="p-4 space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">カバー画像（任意）</label>
            <div className="relative h-24 bg-secondary rounded-lg overflow-hidden">
              {coverPreview && <img src={coverPreview} alt="カバープレビュー" className="absolute inset-0 w-full h-full object-cover" />}
              <input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; if (file) { setCoverImage(file); const reader = new FileReader(); reader.onload = () => setCoverPreview(reader.result as string); reader.readAsDataURL(file); } }} className="absolute inset-0 opacity-0 cursor-pointer" aria-label="カバー画像を選択" />
              <div className="absolute inset-0 flex items-center justify-center bg-black/30 text-white text-sm">クリックして画像を選択</div>
            </div>
            {coverPreview && <button type="button" onClick={() => { setCoverImage(null); setCoverPreview(null); }} className="text-sm text-destructive hover:underline mt-1">画像を削除</button>}
          </div>
          <div>
            <label htmlFor="edit-list-name" className="block text-sm font-medium mb-1">名前</label>
            <input id="edit-list-name" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={25} placeholder="リスト名" className="w-full rounded-lg border border-border px-3 py-2 outline-none focus:border-primary" />
          </div>
          <div>
            <label htmlFor="edit-list-desc" className="block text-sm font-medium mb-1">説明（任意）</label>
            <textarea id="edit-list-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={100} rows={3} placeholder="リストの説明" className="w-full rounded-lg border border-border px-3 py-2 outline-none focus:border-primary resize-none" />
          </div>
          <label className="flex items-center gap-3 cursor-pointer">
            <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="h-5 w-5 rounded" />
            <div><span className="font-medium">非公開にする</span><p className="text-sm text-muted-foreground">非公開リストは自分だけが見ることができます</p></div>
          </label>
        </div>
      </div>
    </div>
  );
}
