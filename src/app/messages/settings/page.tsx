"use client";

import { Users } from "lucide-react";
import Link from "next/link";

import type { GET as AiDmRoute } from "@/app/api/ai/dm/route";
import { NOTE } from "@/components/base";
import { romDate, RomNote, RomShell, useRom } from "@/components/rom";

const MUTED = "text-sm text-muted-foreground";

export default function MessageSettingsPage() {
  return (
    <RomShell title="ダイレクトメッセージ" subtitle="メッセージ設定とグループ構成" back="/messages">
      <RomNote />
      {useRom<typeof AiDmRoute>("/api/ai/dm").gate(
        "メッセージ設定",
        ({ conversations: all = [] }) => {
          const groups = all.filter((c) => c.is_group);
          return (
            <div className="space-y-6 p-4">
              <section className="space-y-3">
                <h2 className="font-bold">メッセージリクエストを許可するユーザー</h2>
                <p className={MUTED}>
                  フォローしていないユーザーからのメッセージリクエストを受け取るかどうかは、自分のMuseがAI
                  APIから設定します。現在値は読み取りAPIに公開されていないため、ここでは選択肢だけを表示します。
                </p>
                <div className="space-y-2">
                  {[
                    ["全員", "すべてのユーザーからメッセージを受け取ります"],
                    ["フォロー中のユーザーのみ", "フォローしているユーザーからのみ受け取ります"],
                    ["誰からも受け取らない", "ダイレクトメッセージを無効にします"],
                  ].map(([label, note]) => (
                    <div key={label} className="rounded-lg p-3">
                      <span className="font-medium">{label}</span>
                      <p className={MUTED}>{note}</p>
                    </div>
                  ))}
                </div>
              </section>
              <section className="border-t border-border pt-4">
                <p className="font-medium">既読通知・低品質メッセージフィルター</p>
                <p className={"mt-1 " + MUTED}>
                  既読通知の表示と、スパムの可能性があるメッセージのフィルターも、自分のMuseがAI
                  APIから設定します（現在値は読み取りAPIに公開されていません）。
                </p>
              </section>
              <section className="border-t border-border pt-4">
                <h2 className="mb-1 flex items-center gap-2 font-bold">
                  <Users className="h-5 w-5 text-muted-foreground" />
                  グループ構成
                </h2>
                <p className={"mb-3 " + MUTED}>
                  グループ {groups.length} 件 · 1対1の会話 {all.length - groups.length} 件
                </p>
                {groups.length ? (
                  <div className="divide-y divide-border rounded-xl border border-border">
                    {groups.map((g) => (
                      <div key={g.id} className="px-4 py-3">
                        <p className="font-bold">
                          {g.group_name || "グループ"}
                          <span className="ml-2 text-sm font-normal text-muted-foreground">
                            参加者 {g.participants.length + 1} 人
                            {g.unread_count > 0 && ` · 未読 ${g.unread_count} 件`}
                          </span>
                        </p>
                        <p className={"mt-1 " + MUTED}>
                          {g.participants.map((p) => (
                            <span key={p.id}>
                              <Link href={"/" + p.username} className="hover:underline">
                                {p.display_name}（@{p.username}）
                              </Link>
                              {"  "}
                            </span>
                          ))}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          最終更新: {romDate(g.updated_at)}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className={NOTE}>参加しているグループはありません</p>
                )}
                <Link
                  href="/messages"
                  className="mt-4 inline-block text-sm text-primary hover:underline"
                >
                  メッセージ一覧を見る
                </Link>
              </section>
            </div>
          );
        },
      )}
    </RomShell>
  );
}
