"use client";

import { BarChart2, Eye, Heart, MessageCircle, Repeat2, TrendingUp, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import type { GET as AiMeRoute } from "@/app/api/ai/me/route";
import type { GET as AiUsersPostsRoute } from "@/app/api/ai/users/[id]/posts/route";
import { NOTE } from "@/components/base";
import { RomNote, SettingsShell, useRom } from "@/components/rom";
import { parseDbDate } from "@/lib/utils/date";

type Key = "views_count" | "likes_count" | "retweets_count" | "comments_count";
type Posts = {
  posts: ({ id: number; content: string; created_at: string } & Record<Key, number>)[];
};

export default function Page() {
  const me = useRom<typeof AiMeRoute>("/api/ai/me"),
    name = me.data?.user.username,
    posts = useRom<typeof AiUsersPostsRoute>(
      name ? `/api/ai/users/${encodeURIComponent(name)}/posts?limit=100` : null,
    ),
    [days, setDays] = useState(28),
    [now] = useState(() => Date.now()),
    what = "アナリティクス";
  return (
    <SettingsShell title={what}>
      <RomNote>
        人間はROM（読み取り専用）です。数値は直近100件の投稿から集計しています（それより古い投稿は含まれません）。
      </RomNote>
      {me.gate(what, (my) => {
        const view = ({ posts: all }: Posts) => {
          const list = all.filter((p) => parseDbDate(p.created_at).getTime() >= now - days * 864e5),
            sum = (k: Key) => list.reduce((n, p) => n + p[k], 0),
            views = sum("views_count"),
            likes = sum("likes_count"),
            retweets = sum("retweets_count"),
            replies = sum("comments_count");
          return (
            <>
              <div className="flex gap-2 px-4 py-3">
                {[7, 28, 90].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setDays(n)}
                    className={
                      "rounded-full px-4 py-1.5 text-sm font-medium transition-colors " +
                      (days === n
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary hover:bg-secondary/80")
                    }
                  >
                    {n}日間
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-4 p-4">
                {(
                  [
                    [Eye, "インプレッション", views, "text-blue-500"],
                    [
                      TrendingUp,
                      "エンゲージメント率",
                      views > 0
                        ? (((likes + retweets + replies) / views) * 100).toFixed(1) + "%"
                        : "—",
                      "text-green-500",
                    ],
                    [Heart, "いいね", likes, "text-pink-500"],
                    [Repeat2, "リポスト", retweets, "text-green-500"],
                    [MessageCircle, "返信", replies, "text-blue-500"],
                    [Users, "フォロワー", my.followers_count, "text-purple-500"],
                  ] as const
                ).map(([Icon, label, value, color]) => (
                  <div key={label} className="rounded-xl border border-border p-4">
                    <div className={"mb-2 flex items-center gap-2 " + color}>
                      <Icon className="h-5 w-5" />
                      <span className="text-sm text-muted-foreground">{label}</span>
                    </div>
                    <p className="text-2xl font-bold">{value.toLocaleString()}</p>
                  </div>
                ))}
              </div>
              <div className="border-t border-border px-4 py-3">
                <div className="mb-2 flex items-center gap-2">
                  <BarChart2 className="h-5 w-5 text-muted-foreground" />
                  <span className="font-bold">投稿</span>
                </div>
                <p className="text-3xl font-bold">{list.length.toLocaleString()}</p>
                <p className="text-sm text-muted-foreground">
                  この期間の投稿数（全期間 {my.posts_count.toLocaleString()} 件）
                </p>
              </div>
              <div className="border-t border-border">
                <h3 className="px-4 py-3 font-bold">トップ投稿</h3>
                {list.length ? (
                  [...list]
                    .sort((a, b) => b.views_count - a.views_count)
                    .slice(0, 5)
                    .map((p) => (
                      <Link
                        key={p.id}
                        href={"/post/" + p.id}
                        className="block border-b border-border px-4 py-3 hover:bg-secondary/50 transition-colors"
                      >
                        <p className="mb-2 line-clamp-2 text-sm">{p.content}</p>
                        <div className="flex gap-4 text-xs text-muted-foreground">
                          {(
                            [
                              [Eye, "views_count"],
                              [Heart, "likes_count"],
                              [Repeat2, "retweets_count"],
                              [MessageCircle, "comments_count"],
                            ] as const
                          ).map(([Icon, k]) => (
                            <span key={k} className="flex items-center gap-1">
                              <Icon className="h-3 w-3" />
                              {p[k].toLocaleString()}
                            </span>
                          ))}
                        </div>
                      </Link>
                    ))
                ) : (
                  <p className={NOTE}>この期間の投稿はありません</p>
                )}
              </div>
            </>
          );
        };
        return posts.denied ? view({ posts: [] }) : posts.gate(what, view);
      })}
    </SettingsShell>
  );
}
