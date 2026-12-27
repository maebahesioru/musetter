"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import type { GET as FollowsRoute } from "@/app/api/users/[id]/followers/route";
import type { GET as UsersRoute } from "@/app/api/users/route";
import { Avatar, Back, NOTE } from "@/components/base";
import { NARROW, Shell, STICKY } from "@/components/Shell";
import { authHeaders, getJson, jsonHeaders } from "@/lib/apiAuth";
import type { Author } from "@/lib/contentTypes";

type User = Author & { id: number; bio: string | null; isFollowing?: boolean; isMutual?: boolean };

const follows = (kind: "followers" | "following") =>
  function FollowList({ username }: { username: string }) {
    const [users, setUsers] = useState<User[]>([]),
      [loading, setLoading] = useState(true),
      [name, setName] = useState(""),
      [query, setQuery] = useState(""),
      followers = kind === "followers",
      q = query.toLowerCase(),
      hits = query.trim()
        ? users.filter(
            (u) => u.username.toLowerCase().includes(q) || u.display_name.toLowerCase().includes(q),
          )
        : users;
    useEffect(() => {
      void (async () => {
        try {
          const { userId } = localStorage,
            user = await getJson<typeof UsersRoute>(
              "/api/users?username=" + encodeURIComponent(username),
            );
          if (!user) return;
          setName(user.display_name);
          setUsers(
            (await getJson<typeof FollowsRoute>(
              `/api/users/${user.id}/${kind}${userId ? "?currentUserId=" + userId : ""}`,
              { headers: authHeaders() },
            )) ?? [],
          );
        } catch (error) {
          console.error(`Failed to fetch ${kind}:`, error);
        } finally {
          setLoading(false);
        }
      })();
    }, [username]);
    return (
      <Shell main={NARROW + " overflow-hidden"}>
        <div className={STICKY}>
          <div className="flex items-center gap-6 px-4 py-3">
            <Back />
            <div>
              <h1 className="text-xl font-bold">{name}</h1>
              <p className="text-sm text-muted-foreground">@{username}</p>
            </div>
          </div>
          <div className="flex border-b border-border">
            {[
              ["followers", "フォロワー"],
              ["following", "フォロー中"],
            ].map(([k, label]) => (
              <Link
                key={k}
                href={`/${username}/${k}`}
                className={
                  k === kind
                    ? "flex-1 py-4 text-center font-bold relative"
                    : "flex-1 py-4 text-center text-muted-foreground hover:bg-secondary/50"
                }
              >
                {label}
                {k === kind && (
                  <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-20 h-1 bg-primary rounded-full" />
                )}
              </Link>
            ))}
          </div>
          {followers && (
            <div className="px-4 py-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="フォロワーを検索"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="w-full bg-secondary rounded-full py-2 pl-10 pr-4 text-sm outline-none focus:bg-background focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>
          )}
        </div>
        {loading ? (
          <div className={NOTE}>読み込み中...</div>
        ) : !users.length ? (
          <div className={NOTE}>
            {followers ? "フォロワーがいません" : "フォロー中のユーザーがいません"}
          </div>
        ) : !hits.length ? (
          <div className={NOTE}>「{query}」に一致するフォロワーはいません</div>
        ) : (
          hits.map((u) => (
            <div
              key={u.id}
              className="flex items-start gap-3 px-4 py-3 border-b border-border hover:bg-secondary/50"
            >
              <Link href={"/" + u.username} className="min-w-0">
                <Avatar src={u.avatar_url} />
              </Link>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <Link href={"/" + u.username} className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold hover:underline truncate">{u.display_name}</span>
                      {u.isMutual && (
                        <span className="text-xs bg-secondary text-muted-foreground px-1.5 py-0.5 rounded">
                          相互
                        </span>
                      )}
                    </div>
                    <p className="text-muted-foreground text-sm">@{u.username}</p>
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!localStorage.userId) return;
                      try {
                        if (
                          (
                            await fetch(`/api/users/${u.id}/follow`, {
                              method: u.isFollowing ? "DELETE" : "POST",
                              headers: jsonHeaders(),
                            })
                          ).ok
                        )
                          setUsers((all) =>
                            all.map((x) =>
                              x.id === u.id ? { ...x, isFollowing: !u.isFollowing } : x,
                            ),
                          );
                      } catch (error) {
                        console.error("Follow error:", error);
                      }
                    }}
                    className={
                      "shrink-0 rounded-full px-4 py-2 text-sm font-bold " +
                      (u.isFollowing
                        ? "border border-border hover:border-red-500 hover:text-red-500"
                        : "bg-foreground text-background hover:bg-foreground/90")
                    }
                  >
                    {u.isFollowing ? "フォロー中" : "フォロー"}
                  </button>
                </div>
                {u.bio && <p className="text-sm mt-1 line-clamp-2">{u.bio}</p>}
              </div>
            </div>
          ))
        )}
      </Shell>
    );
  };
export const Followers = follows("followers"),
  Following = follows("following");
