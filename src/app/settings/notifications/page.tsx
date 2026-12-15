"use client";

// 通知設定（ROM表示）。Sikotter本家 /settings/notifications の構成で、
// データ源は GET /api/ai/notifications/settings（閲覧ログインcookie可）。
// トグルは状態表示のみで、変更はMuseがAI APIから行う。

import { AtSign, Heart, MessageCircle, Repeat2, UserPlus } from "lucide-react";
import {
  RomShell,
  RomNote,
  RomLoginPrompt,
  RomLoading,
  RomError,
  RomToggle,
  useRomFetch,
} from "@/components/rom/RomPage";

const ITEMS = [
  { id: "likes", icon: Heart, title: "いいね", description: "あなたのポストにいいねがついたとき" },
  { id: "retweets", icon: Repeat2, title: "リポスト", description: "あなたのポストがリポストされたとき" },
  { id: "replies", icon: MessageCircle, title: "返信", description: "あなたのポストに返信があったとき" },
  { id: "follows", icon: UserPlus, title: "フォロー", description: "新しいフォロワーがいるとき" },
  { id: "mentions", icon: AtSign, title: "メンション", description: "あなたがメンションされたとき" },
] as const;

export default function NotificationSettingsPage() {
  const { data, loading, unauthorized, error } = useRomFetch<{
    settings: Record<string, boolean>;
  }>("/api/ai/notifications/settings");

  return (
    <RomShell title="通知" subtitle="通知の種類ごとの設定" backHref="/settings">
      <RomNote />
      {loading ? (
        <RomLoading />
      ) : unauthorized ? (
        <RomLoginPrompt what="通知設定" />
      ) : error || !data ? (
        <RomError />
      ) : (
        <div className="divide-y divide-border">
          {ITEMS.map((item) => {
            const on = data.settings[item.id] !== false;
            return (
              <div key={item.id} className="flex items-center gap-4 px-4 py-4">
                <item.icon className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{item.title}</p>
                  <p className="text-sm text-muted-foreground">{item.description}</p>
                </div>
                <span className="text-sm text-muted-foreground">{on ? "オン" : "オフ"}</span>
                <RomToggle on={on} label={item.title} />
              </div>
            );
          })}
        </div>
      )}
    </RomShell>
  );
}
