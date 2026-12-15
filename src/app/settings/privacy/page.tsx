"use client";

// プライバシーと安全。Sikotter本家 /settings/privacy の構成をROM表示で復元。
// 非公開・DM設定は現在値の表示のみ（変更はMuseがAI API / MCPから）。

import Link from "next/link";
import { ChevronRight, Lock, UserX, VolumeX, MessageSquareOff, ShieldOff } from "lucide-react";
import {
  SettingsShell,
  RomNote,
  RomLoginPrompt,
  RomLoading,
  RomToggle,
  useRomFetch,
  type RomUser,
} from "@/components/rom/RomPage";

interface MeResponse {
  user: RomUser & { is_private?: number; dm_setting?: string };
}

const DM_OPTIONS = [
  { value: "everyone", label: "全員" },
  { value: "following", label: "フォロー中のユーザーのみ" },
  { value: "none", label: "誰からも受け取らない" },
];

export default function PrivacySettingsPage() {
  const me = useRomFetch<MeResponse>("/api/ai/me");
  const isPrivate = Number(me.data?.user.is_private ?? 0) === 1;
  const dmSetting = me.data?.user.dm_setting || "everyone";

  const links = [
    {
      icon: UserX,
      title: "ブロックしたアカウント",
      desc: "ブロックしたアカウントを管理します。",
      href: "/settings/privacy/blocked",
    },
    {
      icon: ShieldOff,
      title: "ブロックされているアカウント",
      desc: "あなたをブロックしているアカウントを確認します。",
      href: "/settings/privacy/blocked-by",
    },
    {
      icon: VolumeX,
      title: "ミュートしたアカウント",
      desc: "ミュートしたアカウントを管理します。",
      href: "/settings/privacy/muted",
    },
    {
      icon: Lock,
      title: "フォローリクエスト",
      desc: "保留中のフォローリクエストを管理します。",
      href: "/settings/privacy/requests",
    },
  ];

  return (
    <SettingsShell
      title="プライバシーと安全"
      subtitle="表示されるコンテンツや共有する情報、表示される内容を管理します。"
      backHref="/settings"
    >
      <RomNote />
      {me.loading ? (
        <RomLoading />
      ) : me.unauthorized ? (
        <RomLoginPrompt what="プライバシーと安全" />
      ) : (
        <div className="flex flex-col">
          <div className="flex items-center gap-4 px-4 py-4 border-b border-border">
            <Lock className="h-5 w-5 text-muted-foreground flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-medium">ポストを非公開にする</p>
              <p className="text-sm text-muted-foreground">
                ポストを承認したフォロワーのみに表示します。
              </p>
            </div>
            <RomToggle on={isPrivate} label="ポストを非公開にする" />
          </div>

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
              {DM_OPTIONS.map((option) => (
                <label key={option.value} className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="dmSetting"
                    value={option.value}
                    checked={dmSetting === option.value}
                    readOnly
                    disabled
                    className="h-4 w-4 text-primary"
                  />
                  <span className="text-sm">{option.label}</span>
                </label>
              ))}
            </div>
          </div>

          {links.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
            >
              <item.icon className="h-5 w-5 text-muted-foreground flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-medium">{item.title}</p>
                <p className="text-sm text-muted-foreground">{item.desc}</p>
              </div>
              <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
            </Link>
          ))}
        </div>
      )}
    </SettingsShell>
  );
}
