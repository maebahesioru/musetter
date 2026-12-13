"use client";

import { useState } from "react";
import { X, Camera } from "lucide-react";
import { ImageCropper } from "@/components/ImageCropper";

interface User {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  header_url: string | null;
  bio: string | null;
  location: string | null;
  website: string | null;
  birth_date: string | null;
  created_at: string;
}

interface ProfileEditModalProps {
  user: User;
  onClose: () => void;
  onSave: (updatedUser: Partial<User>) => void;
}

export function ProfileEditModal({ user, onClose, onSave }: ProfileEditModalProps) {
  const [editName, setEditName] = useState(user.display_name);
  const [editBio, setEditBio] = useState(user.bio || "");
  const [editLocation, setEditLocation] = useState(user.location || "");
  const [editWebsite, setEditWebsite] = useState(user.website || "");
  const [editBirthDate, setEditBirthDate] = useState(user.birth_date || "");
  const [editAvatarUrl, setEditAvatarUrl] = useState(user.avatar_url || "");
  const [editHeaderUrl, setEditHeaderUrl] = useState(user.header_url || "");
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [cropperImage, setCropperImage] = useState<string | null>(null);
  const [cropperType, setCropperType] = useState<"avatar" | "header">("avatar");

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>, type: "avatar" | "header") => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      setCropperImage(reader.result as string);
      setCropperType(type);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleCropComplete = async (croppedBlob: Blob) => {
    setIsUploading(true);
    setCropperImage(null);

    try {
      const formData = new FormData();
      formData.append("file", croppedBlob, "cropped.jpg");
      formData.append("type", cropperType);

      // CSRFトークンとアクセストークンを取得
      const csrfToken = document.cookie
        .split("; ")
        .find((row) => row.startsWith("csrfToken="))
        ?.split("=")[1];
      const accessToken = localStorage.getItem("accessToken");

      const headers: Record<string, string> = {};
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;

      const response = await fetch("/api/upload", { method: "POST", headers, body: formData });

      if (response.ok) {
        const data = await response.json();
        if (cropperType === "avatar") {
          setEditAvatarUrl(data.url);
        } else {
          setEditHeaderUrl(data.url);
        }
      } else {
        const data = await response.json();
        console.error("Upload error:", data.error);
        alert(`アップロードエラー: ${data.error || "不明なエラー"}`);
      }
    } catch (error) {
      console.error("Upload error:", error);
      alert("アップロード中にエラーが発生しました");
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveProfile = async () => {
    setIsSaving(true);

    try {
      // CSRFトークンとアクセストークンを取得
      const csrfToken = document.cookie
        .split("; ")
        .find((row) => row.startsWith("csrfToken="))
        ?.split("=")[1];
      const accessToken = localStorage.getItem("accessToken");

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;

      const response = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          display_name: editName,
          bio: editBio,
          avatar_url: editAvatarUrl || null,
          header_url: editHeaderUrl || null,
          location: editLocation || null,
          website: editWebsite || null,
          birth_date: editBirthDate || null,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        // APIから返された最新のユーザー情報を使用
        const updatedUser = data.user || {
          display_name: editName,
          bio: editBio,
          avatar_url: editAvatarUrl || null,
          header_url: editHeaderUrl || null,
          location: editLocation || null,
          website: editWebsite || null,
          birth_date: editBirthDate || null,
        };
        onSave(updatedUser);
        localStorage.setItem("displayName", updatedUser.display_name || editName);
        if (updatedUser.avatar_url || editAvatarUrl) {
          localStorage.setItem("avatarUrl", updatedUser.avatar_url || editAvatarUrl);
          // sessionStorageも更新（MobileHeader/Sidebarで使用）
          sessionStorage.setItem("user_avatar", updatedUser.avatar_url || editAvatarUrl);
        } else {
          localStorage.removeItem("avatarUrl");
          sessionStorage.removeItem("user_avatar");
        }
        // プロフィール更新フラグを設定（フィードのキャッシュをクリアするため）
        localStorage.setItem("profileUpdated", Date.now().toString());
        onClose();
      } else {
        const data = await response.json();
        console.error("Failed to save profile:", data.error);
      }
    } catch (error) {
      console.error("Failed to save profile:", error);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      {cropperImage && (
        <ImageCropper
          imageSrc={cropperImage}
          aspectRatio={cropperType === "avatar" ? 1 : 3}
          onCropComplete={handleCropComplete}
          onCancel={() => setCropperImage(null)}
          title={cropperType === "avatar" ? "プロフィール画像を編集" : "ヘッダー画像を編集"}
        />
      )}

      <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center">
        <div className="rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto bg-background">
          {/* モーダルヘッダー */}
          <div className="sticky top-0 flex items-center justify-between px-4 py-3 border-b border-border bg-background">
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full p-1 hover:bg-secondary transition-colors"
                aria-label="閉じる"
              >
                <X className="h-5 w-5" />
              </button>
              <h2 className="text-xl font-bold">プロフィールを編集</h2>
            </div>
            <button
              type="button"
              onClick={handleSaveProfile}
              disabled={isSaving}
              className="px-4 py-1.5 rounded-full bg-foreground text-background font-bold hover:bg-foreground/90 disabled:opacity-50"
            >
              {isSaving ? "保存中..." : "保存"}
            </button>
          </div>

          {/* バナー画像 */}
          <div
            className={`relative h-48 bg-gradient-to-r from-gray-300 to-gray-400 header-image-bg ${editHeaderUrl ? "" : ""}`}
            style={editHeaderUrl ? { backgroundImage: `url(${editHeaderUrl})` } : undefined}
          >
            <div className="absolute inset-0 flex items-center justify-center gap-4">
              <label className="rounded-full bg-black/50 p-3 hover:bg-black/70 transition-colors cursor-pointer">
                <Camera className="h-6 w-6 text-white" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImageSelect(e, "header")}
                  disabled={isUploading}
                  aria-label="バナー画像をアップロード"
                />
              </label>
              {editHeaderUrl && (
                <button
                  type="button"
                  onClick={() => setEditHeaderUrl("")}
                  className="rounded-full bg-black/50 p-3 hover:bg-black/70 transition-colors"
                  aria-label="バナー画像を削除"
                >
                  <X className="h-6 w-6 text-white" />
                </button>
              )}
            </div>
            {isUploading && (
              <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                <span className="text-white">アップロード中...</span>
              </div>
            )}
          </div>

          {/* アバター */}
          <div className="px-4 -mt-16 mb-4">
            <div className="relative inline-block">
              <img
                src={editAvatarUrl || "/default-avatar.png"}
                alt="アバター"
                className="h-28 w-28 rounded-full border-4 border-background object-cover"
              />
              <label className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 hover:bg-black/70 transition-colors cursor-pointer">
                <Camera className="h-6 w-6 text-white" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImageSelect(e, "avatar")}
                  disabled={isUploading}
                  aria-label="プロフィール画像をアップロード"
                />
              </label>
            </div>
          </div>

          {/* フォーム */}
          <div className="px-4 pb-6 space-y-6">
            <FormField label="名前" value={editName} onChange={setEditName} maxLength={50} />

            <div className="bg-secondary rounded-lg p-3 text-sm text-muted-foreground">
              <p>名前やプロフィール画像を変更した場合、審査が完了するまで青いチェックマークは表示されなくなります。</p>
              <a
                href="https://help.x.com/ja/managing-your-account/about-x-verified-accounts"
                target="_blank"
                rel="noopener noreferrer"
                className="text-foreground font-bold hover:underline mt-1 inline-block"
              >
                詳細はこちら
              </a>
            </div>

            <FormField label="自己紹介" value={editBio} onChange={setEditBio} maxLength={160} multiline />
            <FormField label="場所" value={editLocation} onChange={setEditLocation} maxLength={30} placeholder="場所を入力" />
            <FormField label="ウェブサイト" value={editWebsite} onChange={setEditWebsite} type="url" placeholder="https://example.com" />
            <FormField label="生年月日" value={editBirthDate} onChange={setEditBirthDate} type="date" max={new Date().toISOString().split("T")[0]} />

            {/* 未実装機能は押せるように見せず「準備中」と明示する */}
            <div
              aria-disabled="true"
              className="w-full flex items-center justify-between px-4 py-4 border-t border-border -mx-4 px-8 opacity-60"
            >
              <span className="text-foreground font-bold">拡張プロフィール</span>
              <span className="text-xs rounded-full bg-secondary px-2 py-0.5 text-muted-foreground">準備中</span>
            </div>

            <div
              aria-disabled="true"
              className="w-full flex items-center justify-between px-4 py-4 border-t border-border -mx-4 px-8 opacity-60"
            >
              <span className="text-foreground font-bold">Proプラン</span>
              <span className="text-xs rounded-full bg-secondary px-2 py-0.5 text-muted-foreground">準備中</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function FormField({
  label,
  value,
  onChange,
  maxLength,
  multiline,
  type = "text",
  placeholder,
  max,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  maxLength?: number;
  multiline?: boolean;
  type?: string;
  placeholder?: string;
  max?: string;
}) {
  const id = `edit-${label}`;

  return (
    <div className="border border-border rounded-md focus-within:border-primary focus-within:border-2">
      <label htmlFor={id} className="block px-3 pt-2 text-xs text-muted-foreground">{label}</label>
      {multiline ? (
        <textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full px-3 pb-2 pt-1 text-foreground outline-none bg-transparent resize-none min-h-[100px]"
          maxLength={maxLength}
          placeholder={placeholder}
        />
      ) : (
        <input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full px-3 pb-2 pt-1 text-foreground outline-none bg-transparent placeholder:text-muted-foreground"
          maxLength={maxLength}
          placeholder={placeholder}
          max={max}
        />
      )}
    </div>
  );
}
