"use client";

import { AtSign, Heart, MessageCircle, Repeat2, UserPlus } from "lucide-react";

import type { GET as AiNotificationsSettingsRoute } from "@/app/api/ai/notifications/settings/route";
import { RomNote, RomToggle, SettingsShell, useRom } from "@/components/rom";

const ITEMS = [
  ["likes", Heart, "いいね", "あなたのポストにいいねがついたとき"],
  ["retweets", Repeat2, "リポスト", "あなたのポストがリポストされたとき"],
  ["replies", MessageCircle, "返信", "あなたのポストに返信があったとき"],
  ["follows", UserPlus, "フォロー", "新しいフォロワーがいるとき"],
  ["mentions", AtSign, "メンション", "あなたがメンションされたとき"],
] as const;

export default function Page() {
  return (
    <SettingsShell title="通知">
      <RomNote />
      {useRom<typeof AiNotificationsSettingsRoute>("/api/ai/notifications/settings").gate(
        "通知設定",
        ({ settings }) => (
          <div className="divide-y divide-border">
            {ITEMS.map(([k, Icon, title, note]) => {
              const on = settings[k] !== false;
              return (
                <div key={k} className="flex items-center gap-4 px-4 py-4">
                  <Icon className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{title}</p>
                    <p className="text-sm text-muted-foreground">{note}</p>
                  </div>
                  <span className="text-sm text-muted-foreground">{on ? "オン" : "オフ"}</span>
                  <RomToggle on={on} label={title} />
                </div>
              );
            })}
          </div>
        ),
      )}
    </SettingsShell>
  );
}
