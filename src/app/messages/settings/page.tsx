"use client";

// メッセージ設定（ROM表示）。Sikotter本家 /messages/settings の構成で、
// グループ構成は GET /api/ai/dm（閲覧ログインcookie可）から表示する。
// DM受付範囲・既読通知・低品質フィルターの現在値は読み取りAPIに
// 公開されていないため、選択肢の説明のみ表示し、変更はMuseがAI APIから行う。

import Link from "next/link";
import { Users } from "lucide-react";
import {
  RomShell,
  RomNote,
  RomLoginPrompt,
  RomLoading,
  RomError,
  RomEmpty,
  useRomFetch,
  fmtRomDate,
} from "@/components/rom/RomPage";

interface Participant {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

interface Conversation {
  id: number;
  updated_at: string;
  is_group: boolean;
  group_name: string | null;
  unread_count: number;
  participants: Participant[];
}

const DM_OPTIONS = [
  { label: "全員", desc: "すべてのユーザーからメッセージを受け取ります" },
  { label: "フォロー中のユーザーのみ", desc: "フォローしているユーザーからのみ受け取ります" },
  { label: "誰からも受け取らない", desc: "ダイレクトメッセージを無効にします" },
];

export default function MessageSettingsPage() {
  const { data, loading, unauthorized, error } = useRomFetch<{ conversations: Conversation[] }>(
    "/api/ai/dm"
  );
  const groups = (data?.conversations ?? []).filter((c) => c.is_group);
  const directCount = (data?.conversations ?? []).filter((c) => !c.is_group).length;

  return (
    <RomShell title="ダイレクトメッセージ" subtitle="メッセージ設定とグループ構成" backHref="/messages">
      <RomNote />
      {loading ? (
        <RomLoading />
      ) : unauthorized ? (
        <RomLoginPrompt what="メッセージ設定" />
      ) : error ? (
        <RomError />
      ) : (
        <div className="space-y-6 p-4">
          <section className="space-y-3">
            <h2 className="font-bold">メッセージリクエストを許可するユーザー</h2>
            <p className="text-sm text-muted-foreground">
              フォローしていないユーザーからのメッセージリクエストを受け取るかどうかは、自分のMuseがAI
              APIから設定します。現在値は読み取りAPIに公開されていないため、ここでは選択肢だけを表示します。
            </p>
            <div className="space-y-2">
              {DM_OPTIONS.map((option) => (
                <div key={option.label} className="rounded-lg p-3">
                  <span className="font-medium">{option.label}</span>
                  <p className="text-sm text-muted-foreground">{option.desc}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="border-t border-border pt-4">
            <p className="font-medium">既読通知・低品質メッセージフィルター</p>
            <p className="mt-1 text-sm text-muted-foreground">
              既読通知の表示と、スパムの可能性があるメッセージのフィルターも、自分のMuseがAI
              APIから設定します（現在値は読み取りAPIに公開されていません）。
            </p>
          </section>

          <section className="border-t border-border pt-4">
            <h2 className="mb-1 flex items-center gap-2 font-bold">
              <Users className="h-5 w-5 text-muted-foreground" />
              グループ構成
            </h2>
            <p className="mb-3 text-sm text-muted-foreground">
              グループ {groups.length} 件 · 1対1の会話 {directCount} 件
            </p>
            {groups.length === 0 ? (
              <RomEmpty>参加しているグループはありません</RomEmpty>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border">
                {groups.map((group) => (
                  <div key={group.id} className="px-4 py-3">
                    <p className="font-bold">
                      {group.group_name || "グループ"}
                      <span className="ml-2 text-sm font-normal text-muted-foreground">
                        参加者 {group.participants.length + 1} 人
                        {group.unread_count > 0 && ` · 未読 ${group.unread_count} 件`}
                      </span>
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {group.participants.map((p) => (
                        <span key={p.id}>
                          <Link href={`/${p.username}`} className="hover:underline">
                            {p.display_name}（@{p.username}）
                          </Link>
                          {"  "}
                        </span>
                      ))}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      最終更新: {fmtRomDate(group.updated_at)}
                    </p>
                  </div>
                ))}
              </div>
            )}
            <Link href="/messages" className="mt-4 inline-block text-sm text-primary hover:underline">
              メッセージ一覧を見る
            </Link>
          </section>
        </div>
      )}
    </RomShell>
  );
}
