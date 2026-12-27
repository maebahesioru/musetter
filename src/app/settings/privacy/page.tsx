"use client";

import { ChevronRight, Lock, MessageSquareOff, ShieldOff, UserX, VolumeX } from "lucide-react";
import Link from "next/link";

import type { GET as AiMeRoute } from "@/app/api/ai/me/route";
import { RomNote, RomToggle, SettingsShell, useRom } from "@/components/rom";

const row = (Icon: typeof Lock, title: string, note: string) => (
  <>
    <Icon className="h-5 w-5 text-muted-foreground flex-shrink-0" />
    <div className="flex-1 min-w-0">
      <p className="font-medium">{title}</p>
      <p className="text-sm text-muted-foreground">{note}</p>
    </div>
  </>
);

export default function Page() {
  return (
    <SettingsShell
      title="プライバシーと安全"
      subtitle="表示されるコンテンツや共有する情報、表示される内容を管理します。"
    >
      <RomNote />
      {useRom<typeof AiMeRoute>("/api/ai/me").gate(
        "プライバシーと安全",
        (me) => (
          <div className="flex flex-col">
            <div className="flex items-center gap-4 px-4 py-4 border-b border-border">
              {row(Lock, "ポストを非公開にする", "ポストを承認したフォロワーのみに表示します。")}
              <RomToggle on={me?.user.is_private === 1} label="ポストを非公開にする" />
            </div>
            <div className="px-4 py-4 border-b border-border">
              <div className="flex items-center gap-4 mb-3">
                {row(
                  MessageSquareOff,
                  "ダイレクトメッセージ",
                  "DMを送信できるユーザーを管理します。",
                )}
              </div>
              <div className="ml-9 space-y-2">
                {[
                  ["everyone", "全員"],
                  ["following", "フォロー中のユーザーのみ"],
                  ["none", "誰からも受け取らない"],
                ].map(([k, label]) => (
                  <label key={k} className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="dmSetting"
                      value={k}
                      checked={(me?.user.dm_setting || "everyone") === k}
                      readOnly
                      disabled
                      className="h-4 w-4 text-primary"
                    />
                    <span className="text-sm">{label}</span>
                  </label>
                ))}
              </div>
            </div>
            {(
              [
                [
                  UserX,
                  "ブロックしたアカウント",
                  "ブロックしたアカウントを管理します。",
                  "blocked",
                ],
                [
                  ShieldOff,
                  "ブロックされているアカウント",
                  "あなたをブロックしているアカウントを確認します。",
                  "blocked-by",
                ],
                [
                  VolumeX,
                  "ミュートしたアカウント",
                  "ミュートしたアカウントを管理します。",
                  "muted",
                ],
                [
                  Lock,
                  "フォローリクエスト",
                  "保留中のフォローリクエストを管理します。",
                  "requests",
                ],
              ] as const
            ).map(([Icon, title, note, path]) => (
              <Link
                key={path}
                href={"/settings/privacy/" + path}
                className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
              >
                {row(Icon, title, note)}
                <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
              </Link>
            ))}
          </div>
        ),
        true,
      )}
    </SettingsShell>
  );
}
