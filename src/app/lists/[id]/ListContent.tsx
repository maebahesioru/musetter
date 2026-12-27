"use client";

import { Lock } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import type { GET as ListsMembersRoute } from "@/app/api/lists/[id]/members/route";
import type { GET as ListsPostsRoute } from "@/app/api/lists/[id]/posts/route";
import type { GET as ListsRoute } from "@/app/api/lists/[id]/route";
import { Avatar, Back, NOTE } from "@/components/base";
import { card } from "@/components/PostCard";
import { NARROW, PAD, Shell, STICKY } from "@/components/Shell";
import { SMALL, Tabs } from "@/components/Tabs";
import { getJson } from "@/lib/apiAuth";
import { copyToClipboard } from "@/lib/clipboard";
import type { Author, Post } from "@/lib/contentTypes";

type List = Author & {
  name: string;
  description: string | null;
  is_private: number;
  cover_image_url: string | null;
  member_count: number;
  follower_count: number;
};
type Member = Author & { id: number; bio: string | null };
const ROUND = "rounded-full p-2.5 hover:bg-secondary transition-colors";

export default function ListDetailPage({ id }: { id: string }) {
  const [list, setList] = useState<List | null>(null),
    [members, setMembers] = useState<Member[]>([]),
    [posts, setPosts] = useState<Post[]>([]),
    [loading, setLoading] = useState(true),
    [tab, setTab] = useState("posts"),
    api = "/api/lists/" + id;
  useEffect(() => {
    void (async () => {
      const { userId } = localStorage;
      try {
        setList(await getJson<typeof ListsRoute>(api + (userId ? "?userId=" + userId : "")));
        const found: Member[] | null = await getJson<typeof ListsMembersRoute>(api + "/members");
        if (!found) return;
        setMembers(found);
        if (found.length)
          setPosts(
            (await getJson<typeof ListsPostsRoute>(
              `${api}/posts?memberIds=${found.map((m) => m.id).join()}${userId ? "&userId=" + userId : ""}`,
            )) ?? [],
          );
      } catch {
      } finally {
        setLoading(false);
      }
    })();
  }, [api]);
  if (loading || !list)
    return (
      <Shell nav main={NARROW + " flex items-center justify-center"}>
        <div className="text-muted-foreground">
          {loading ? "読み込み中..." : "リストが見つかりません"}
        </div>
      </Shell>
    );
  return (
    <Shell nav main={NARROW + PAD}>
      <div className={STICKY}>
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-4">
            <Back c={ROUND} />
            <div>
              <div className="flex items-center gap-1">
                <h1 className="text-xl font-bold">{list.name}</h1>
                {list.is_private && <Lock className="h-4 w-4 text-muted-foreground" />}
              </div>
              <p className="text-sm text-muted-foreground">@{list.username}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const url = `${window.location.origin}/lists/${id}`;
                if (navigator.share)
                  return navigator.share({ title: list.name, url }).catch(() => {});
                alert(
                  (await copyToClipboard(url))
                    ? "リンクをコピーしました"
                    : "リンクをコピーできませんでした",
                );
              }}
              className={ROUND}
              aria-label="共有"
            >
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
                />
              </svg>
            </button>
          </div>
        </div>
      </div>
      {list.cover_image_url && (
        <div className="h-32 bg-gradient-to-r from-secondary to-muted relative overflow-hidden">
          <img
            src={list.cover_image_url}
            alt="リストカバー"
            className="absolute inset-0 w-full h-full object-cover"
          />
        </div>
      )}
      <div className="px-4 py-4 border-b border-border">
        {list.description && <p className="text-foreground/80 mb-3">{list.description}</p>}
        <div className="flex items-center gap-4 text-sm">
          <button type="button" onClick={() => setTab("members")} className="hover:underline">
            <span className="font-bold">{list.member_count}</span>
            <span className="text-muted-foreground"> メンバー</span>
          </button>
          <span className="text-muted-foreground">
            <span className="font-bold text-foreground">{list.follower_count}</span> フォロワー
          </span>
        </div>
        <div className="flex items-center gap-2 mt-3">
          <Link
            href={"/" + list.username}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:underline"
          >
            <Avatar src={list.avatar_url} c="h-5 w-5 rounded-full" />
            <span>{list.display_name}</span>
          </Link>
        </div>
      </div>
      <Tabs
        tabs={[
          ["posts", "ポスト"],
          ["members", "メンバー"],
        ]}
        tab={tab}
        set={setTab}
        c={SMALL}
      />
      <div>
        {tab === "posts" ? (
          !posts.length ? (
            <div className={NOTE}>
              {members.length ? "ポストがありません" : "メンバーが追加されるとポストが表示されます"}
            </div>
          ) : (
            posts.map((p) => card({ ...p, user_id: undefined }))
          )
        ) : !members.length ? (
          <div className={NOTE}>メンバーがいません</div>
        ) : (
          members.map((m) => (
            <Link
              key={m.id}
              href={"/" + m.username}
              className="flex items-start gap-3 px-4 py-3 hover:bg-secondary/50 transition-colors"
            >
              <Avatar src={m.avatar_url} alt={m.display_name} />
              <div className="flex-1 min-w-0">
                <div>
                  <span className="font-bold hover:underline">{m.display_name}</span>
                  <p className="text-muted-foreground text-sm">@{m.username}</p>
                </div>
                {m.bio && (
                  <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{m.bio}</p>
                )}
              </div>
            </Link>
          ))
        )}
      </div>
    </Shell>
  );
}
