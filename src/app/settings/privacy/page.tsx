"use client";

import { useState, useEffect } from "react";
import { ChevronRight, Lock, UserX, VolumeX, MessageSquareOff, Loader2, ArrowLeft, ShieldOff, Eye } from "lucide-react";
import Link from "next/link";
import { authHeaders } from "@/lib/apiAuth";

export default function PrivacyPage() {
  const [isPrivate, setIsPrivate] = useState(false);
  const [dmSetting, setDmSetting] = useState<"everyone" | "following" | "none">("everyone");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const fetchSettings = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/users/${userId}`);
        if (res.ok) {
          const user = await res.json();
          setIsPrivate(user.is_private === 1);
          setDmSetting(user.dm_setting || "everyone");
        }
      } catch (e) {
        console.error("Failed to fetch settings:", e);
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, []);

  const handlePrivateToggle = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ is_private: !isPrivate }),
      });
      if (res.ok) {
        setIsPrivate(!isPrivate);
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "非公開設定の変更に失敗しました");
      }
    } catch (e) {
      console.error("Failed to update:", e);
      alert("非公開設定の変更に失敗しました");
    } finally {
      setSaving(false);
    }
  };

  const handleDmSettingChange = async (setting: "everyone" | "following" | "none") => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ dm_setting: setting }),
      });
      if (res.ok) setDmSetting(setting);
      else { const d = await res.json().catch(() => ({})); alert(d.error || "DM設定の変更に失敗しました"); }
    } catch (e) {
      console.error("Failed to update:", e);
      alert("DM設定の変更に失敗しました");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 border-r border-border max-w-[550px] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex-1 border-r border-border max-w-[600px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-4 px-4 py-3">
          <Link href="/settings" className="md:hidden p-1 rounded-full hover:bg-secondary/50">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h2 className="text-xl font-bold">プライバシーと安全</h2>
        </div>
        <p className="px-4 pb-3 text-sm text-muted-foreground">
          表示されるコンテンツや共有する情報、表示される内容を管理します。
        </p>
      </div>

      <div className="flex flex-col">
        {/* 非公開アカウント */}
        <div className="flex items-center gap-4 px-4 py-4 border-b border-border">
          <Lock className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-medium">ポストを非公開にする</p>
            <p className="text-sm text-muted-foreground">
              ポストを承認したフォロワーのみに表示します。
            </p>
          </div>
          <button
            type="button"
            onClick={handlePrivateToggle}
            aria-pressed={isPrivate}
            disabled={saving}
            className={`relative w-12 h-6 rounded-full transition-colors ${
              isPrivate ? "bg-primary" : "bg-muted"
            } ${saving ? "opacity-50" : ""}`}
            aria-label="非公開設定を切り替え"
          >
            <span
              className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                isPrivate ? "left-7" : "left-1"
              }`}
            />
          </button>
        </div>

        {/* DM設定 */}
        <div className="px-4 py-4 border-b border-border">
          <div className="flex items-center gap-4 mb-3">
            <MessageSquareOff className="h-5 w-5 text-muted-foreground flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-medium">ダイレクトメッセージ</p>
              <p className="text-sm text-muted-foreground">
                DMを送信できるユーザーを管理します。
              </p>
            </div>
          </div>
          <div className="ml-9 space-y-2">
            {[
              { value: "everyone", label: "全員" },
              { value: "following", label: "フォロー中のユーザーのみ" },
              { value: "none", label: "誰からも受け取らない" },
            ].map((option) => (
              <label key={option.value} className="flex items-center gap-3 cursor-pointer">
                <input
                  type="radio"
                  name="dmSetting"
                  value={option.value}
                  checked={dmSetting === option.value}
                  onChange={() => handleDmSettingChange(option.value as typeof dmSetting)}
                  disabled={saving}
                  className="h-4 w-4 text-primary"
                />
                <span className="text-sm">{option.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* ブロック */}
        <Link
          href="/settings/privacy/blocked"
          className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
        >
          <UserX className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-medium">ブロックしたアカウント</p>
            <p className="text-sm text-muted-foreground">ブロックしたアカウントを管理します。</p>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
        </Link>

        {/* ブロックされているアカウント */}
        <Link
          href="/settings/privacy/blocked-by"
          className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
        >
          <ShieldOff className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-medium">ブロックされているアカウント</p>
            <p className="text-sm text-muted-foreground">あなたをブロックしているアカウントを確認します。</p>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
        </Link>

        {/* ミュート */}
        <Link
          href="/settings/privacy/muted"
          className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
        >
          <VolumeX className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-medium">ミュートしたアカウント</p>
            <p className="text-sm text-muted-foreground">ミュートしたアカウントを管理します。</p>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
        </Link>

        {/* プロフィール閲覧者 */}
        <Link
          href="/settings/privacy/profile-viewers"
          className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
        >
          <Eye className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-medium">プロフィールの閲覧者</p>
            <p className="text-sm text-muted-foreground">あなたのプロフィールを閲覧したユーザーを確認します。</p>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
        </Link>

        {/* フォローリクエスト */}
        {isPrivate && (
          <Link
            href="/settings/privacy/requests"
            className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
          >
            <Lock className="h-5 w-5 text-muted-foreground flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-medium">フォローリクエスト</p>
              <p className="text-sm text-muted-foreground">保留中のフォローリクエストを管理します。</p>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          </Link>
        )}
      </div>
    </div>
  );
}
