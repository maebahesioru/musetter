"use client";

import {
  BadgeCheck,
  Ban,
  Calendar,
  Flag,
  Link as LinkIcon,
  MapPin,
  MoreHorizontal,
  VolumeX,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { useEffect, useEffectEvent, useState } from "react";

import type { GET as UsersBlockRoute } from "@/app/api/users/[id]/block/route";
import type { GET as UsersFollowRoute } from "@/app/api/users/[id]/follow/route";
import type { GET as UsersLikesRoute } from "@/app/api/users/[id]/likes/route";
import type { GET as UsersMuteRoute } from "@/app/api/users/[id]/mute/route";
import type { GET as UsersPostsRoute } from "@/app/api/users/[id]/posts/route";
import type { GET as UsersRepliesRoute } from "@/app/api/users/[id]/replies/route";
import type { GET as UsersRoute } from "@/app/api/users/route";
import { Back, NOTE } from "@/components/base";
import { avatarFrame, badgeColor, giftText, nameColor } from "@/components/decor";
import { card } from "@/components/PostCard";
import { STICKY } from "@/components/Shell";
import { Tabs } from "@/components/Tabs";
import { authHeaders, getJson, jsonHeaders, send, json, type Payload } from "@/lib/apiAuth";
import type { Author, Post } from "@/lib/contentTypes";
import { useAuth } from "@/lib/context/AuthContext";
import { useI18n } from "@/lib/context/I18nContext";

type User = Author &
  Record<"header_url" | "bio" | "location" | "website", string | null> & {
    id: number;
    is_verified?: number;
    is_private?: number;
    created_at: string;
    gifts: { item_id: string; count: number }[];
    decoration_collection: { label: string }[];
  } & Partial<
    Record<
      | "risk_label"
      | "badge_label"
      | "name_color"
      | "avatar_frame"
      | "badge_color"
      | "title"
      | "profile_theme",
      string | null
    >
  >;
const THEMES: Record<string, string> = {
    sunset: "bg-gradient-to-r from-orange-400 via-pink-500 to-purple-600",
    ocean: "bg-gradient-to-r from-cyan-400 via-sky-500 to-blue-700",
    forest: "bg-gradient-to-r from-emerald-600 via-teal-500 to-green-400",
    galaxy: "bg-gradient-to-r from-indigo-950 via-purple-700 to-fuchsia-500",
    aurora: "bg-gradient-to-r from-teal-300 via-emerald-400 to-violet-600",
    sakura: "bg-gradient-to-r from-pink-300 via-rose-300 to-pink-500",
    desert: "bg-gradient-to-r from-amber-300 via-orange-400 to-yellow-600",
    snow: "bg-gradient-to-r from-sky-100 via-cyan-200 to-blue-300",
    city: "bg-gradient-to-r from-slate-900 via-indigo-800 to-fuchsia-700",
    lavender: "bg-gradient-to-r from-violet-300 via-purple-300 to-fuchsia-300",
    volcano: "bg-gradient-to-r from-red-700 via-orange-600 to-amber-500",
    meadow: "bg-gradient-to-r from-lime-300 via-green-400 to-emerald-600",
  },
  REASONS: Record<string, string> = {
    1: "spam",
    2: "harassment",
    3: "hate_speech",
    4: "violence",
    5: "misinformation",
    6: "impersonation",
    7: "other",
  },
  MUTED = "text-muted-foreground",
  NOTES = "mb-3 text-sm text-muted-foreground",
  ITEM = "flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 text-[15px]";
const own = (url: string | null) => (url && /^(\/(api\/)?uploads\/|http)/.test(url) ? url : null);

export default function ProfileView({ username }: { username: string }) {
  const { user: auth } = useAuth(),
    { t, formatNumber, formatDate } = useI18n(),
    [user, setUser] = useState<User | null>(null),
    [posts, setPosts] = useState<Post[]>([]),
    [replies, setReplies] = useState<(Post & { parent_post?: Post | undefined })[]>([]),
    [likes, setLikes] = useState<Post[]>([]),
    [tab, setTab] = useState("posts"),
    [loading, setLoading] = useState(true),
    [mine, setMine] = useState(false),
    [me, setMe] = useState<number | null>(null),
    [follow, setFollow] = useState<{
      followingCount: number;
      followersCount: number;
      isFollowing: boolean;
      isFollowedBy?: boolean;
    }>({ followingCount: 0, followersCount: 0, isFollowing: false }),
    [menu, setMenu] = useState(false),
    [muted, setMuted] = useState(false),
    [blocked, setBlocked] = useState(false);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setMe(auth?.id ?? null);
    setMine(auth?.username === username);
  }, [auth, username]);
  const viewer = useEffectEvent(() => ({
    name: auth?.username || localStorage.username,
    id: auth?.id || localStorage.userId,
  }));
  useEffect(() => {
    void (async () => {
      try {
        const u = await getJson<typeof UsersRoute>(
          "/api/users?username=" + encodeURIComponent(username),
        );
        if (!u) return;
        setUser(u);
        const { name, id } = viewer(),
          q = id ? "?currentUserId=" + id : "",
          api = "/api/users/" + u.id;
        setMine(name === username);
        if (id) setMe(Number(id));
        const [followRes, postsRes] = await Promise.all([
          fetch(`${api}/follow${q}`),
          fetch(`${api}/posts${q}`),
        ]);
        if (followRes.ok) setFollow(await json<Payload<typeof UsersFollowRoute>>(followRes));
        if (postsRes.ok) setPosts(await json<Payload<typeof UsersPostsRoute>>(postsRes));
        if (!id || name === username) return;
        const [mute, block] = await Promise.all(
          ["mute", "block"].map((k) =>
            fetch(`${api}/${k}?userId=${id}`, { headers: authHeaders() }),
          ),
        );
        if (mute?.ok) setMuted((await json<Payload<typeof UsersMuteRoute>>(mute)).muted);
        if (block?.ok) setBlocked((await json<Payload<typeof UsersBlockRoute>>(block)).blocked);
      } catch {
      } finally {
        setLoading(false);
      }
    })();
  }, [username]);
  useEffect(() => {
    if (!user) return;
    if (tab === "replies" && !replies.length)
      getJson<typeof UsersRepliesRoute>(`/api/users/${user.id}/replies`)
        .then((d) => setReplies(d ?? []))
        .catch(() => {});
    if (tab === "likes" && !likes.length)
      getJson<typeof UsersLikesRoute>(`/api/users/${user.id}/likes`)
        .then((d) => setLikes(d ?? []))
        .catch(() => {});
  }, [tab, user, replies.length, likes.length]);
  if (loading)
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className={MUTED}>{t("common.loading")}</div>
      </div>
    );
  if (!user) notFound();
  const locked = user.is_private === 1 && !mine && !follow.isFollowing,
    name = { username: user.username },
    count = formatNumber(posts.length),
    toggle = async (k: "mute" | "block", on: boolean, done: () => void) => {
      const failed = t(`profile.${k}Failed`);
      if (!me || (k === "block" && !on && !confirm(t("profile.blockConfirm", name)))) return;
      try {
        const res = await send(
          `/api/users/${user.id}/${k}`,
          { userId: me },
          on ? "DELETE" : "POST",
          jsonHeaders(),
        );
        if (res.ok) done();
        else alert((await json<{ error?: string }>(res).catch(() => null))?.error || failed);
      } catch (error) {
        console.error(`Failed to toggle ${k}:`, error);
        alert(failed);
      }
      setMenu(false);
    },
    report = async () => {
      if (!me) return alert(t("notifications.loginPrompt"));
      const reason =
        REASONS[
          prompt(
            "報告理由を選択してください:\n1. スパム\n2. 嫌がらせ\n3. ヘイトスピーチ\n4. 暴力的なコンテンツ\n5. 誤情報\n6. なりすまし\n7. その他\n\n番号を入力:",
          ) ?? ""
        ];
      if (reason)
        try {
          const description = prompt("詳細を入力してください（任意）:"),
            data = await json<{ message?: string; error?: string }>(
              await send(
                "/api/reports",
                { reporterId: me, reportedUserId: user.id, reason, description },
                "POST",
                jsonHeaders(),
              ),
            );
          alert(data.message || data.error);
        } catch {
          alert("報告に失敗しました");
        }
      setMenu(false);
    },
    header = own(user.header_url),
    list =
      tab === "media"
        ? posts.filter((p) => p.image_url && !p.reposted_by_user_id)
        : locked
          ? null
          : tab === "posts"
            ? posts
            : tab === "likes"
              ? likes
              : replies;
  return (
    <div className="min-h-screen bg-background">
      <div className={STICKY}>
        <div className="flex items-center gap-6 px-4 py-2">
          <Back c="rounded-full p-2.5 hover:bg-secondary transition-colors" label={t("nav.back")} />
          <div>
            <h1 className="text-xl font-bold">{user.display_name}</h1>
            <p className="text-sm text-muted-foreground">{t("profile.postsCount", { count })}</p>
          </div>
        </div>
      </div>
      <div
        className={
          "h-48 relative overflow-hidden " +
          (THEMES[user.profile_theme ?? ""] ?? "bg-gradient-to-r from-gray-300 to-gray-400")
        }
      >
        {header && (
          <img src={header} alt="" className="absolute inset-0 w-full h-full object-cover" />
        )}
      </div>
      <div className="px-4 pb-4">
        <div className="flex justify-between items-start -mt-16 mb-4">
          <img
            src={own(user.avatar_url) ?? "/default-avatar-v3.png"}
            alt={user.display_name}
            className={
              "h-32 w-32 rounded-full border-4 border-background object-cover relative z-10 " +
              avatarFrame(user.avatar_frame, "ring-4", 2)
            }
          />
          <div className="flex gap-2 mt-20">
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenu(!menu)}
                className="rounded-full p-2.5 border border-border hover:bg-secondary/50"
                aria-label={t("post.more")}
              >
                <MoreHorizontal className="h-5 w-5" />
              </button>
              {menu && !mine && (
                <div className="absolute right-0 top-full mt-1 rounded-xl shadow-lg border border-border py-2 z-50 min-w-[200px] bg-background">
                  <button
                    type="button"
                    onClick={() => toggle("mute", muted, () => setMuted(!muted))}
                    className={ITEM}
                  >
                    <VolumeX className="h-5 w-5" />
                    {t("profile.muteUser", name)}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      toggle("block", blocked, () => {
                        setBlocked(!blocked);
                        if (!blocked) setFollow({ ...follow, isFollowing: false });
                      })
                    }
                    className={ITEM + " text-destructive"}
                  >
                    <Ban className="h-5 w-5" />
                    {t("profile.blockUser", name)}
                  </button>
                  <button type="button" onClick={report} className={ITEM}>
                    <Flag className="h-5 w-5" />
                    {t("profile.reportUser", name)}
                  </button>
                </div>
              )}
            </div>
            <span className="flex items-center gap-1.5">
              {user.is_verified === 1 && (
                <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-700 dark:bg-sky-900 dark:text-sky-200">
                  Muse
                </span>
              )}
              {user.risk_label && (
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                  {user.risk_label}
                </span>
              )}
              {user.badge_label && (
                <span className="rounded-full bg-secondary px-3 py-1 text-xs font-bold text-muted-foreground">
                  {user.badge_label}
                </span>
              )}
              {!mine && (
                <span
                  title={t("common.romFollowTitle")}
                  className={
                    "px-4 py-1.5 rounded-full " +
                    (follow.isFollowing
                      ? "border border-border font-bold"
                      : "bg-foreground text-background font-bold")
                  }
                >
                  {t(follow.isFollowing ? "common.following" : "common.follow")}
                </span>
              )}
            </span>
          </div>
        </div>
        <div className="mb-3">
          <h2
            className={
              "text-xl font-bold flex items-center gap-1 " + (nameColor(user.name_color) ?? "")
            }
          >
            {user.display_name}
            {user.is_verified === 1 && (
              <BadgeCheck className={"h-5 w-5 " + badgeColor(user.badge_color)} />
            )}
            {user.title && (
              <span className="rounded-full bg-purple-100 px-2 py-0.5 text-xs font-bold text-purple-700 dark:bg-purple-900 dark:text-purple-200">
                {user.title}
              </span>
            )}
          </h2>
          <div className="flex items-center gap-2">
            <p className={MUTED}>@{user.username}</p>
            {!mine && follow.isFollowedBy && (
              <span className="text-xs bg-secondary text-muted-foreground px-1.5 py-0.5 rounded">
                {t("profile.followBack")}
              </span>
            )}
          </div>
        </div>
        {user.bio && <p className="mb-3 text-foreground [overflow-wrap:anywhere]">{user.bio}</p>}
        {user.gifts.length > 0 && (
          <p className={NOTES}>
            受け取ったギフト: {giftText(user.gifts.map((g) => [g.item_id, g.count]))}
          </p>
        )}
        {user.decoration_collection.length > 0 && (
          <p className={NOTES}>
            装飾コレクション（{user.decoration_collection.length}種）:{" "}
            {user.decoration_collection.map((d) => d.label).join("、")}
          </p>
        )}
        <div className="flex flex-wrap gap-4 text-muted-foreground text-sm mb-3">
          {user.location && (
            <div className="flex items-center gap-1">
              <MapPin className="h-4 w-4" />
              <span>{user.location}</span>
            </div>
          )}
          {user.website && /^https?:\/\//.test(user.website) && (
            <div className="flex items-center gap-1">
              <LinkIcon className="h-4 w-4" />
              <a
                href={user.website}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block py-1 -my-1 text-sky-700 hover:underline break-all dark:text-sky-400"
              >
                {user.website.replace(/^https?:\/\//, "")}
              </a>
            </div>
          )}
          <div className="flex items-center gap-1">
            <Calendar className="h-4 w-4" />
            <span>
              {t("profile.joined", {
                date: formatDate(user.created_at, { year: "numeric", month: "long" }),
              })}
            </span>
          </div>
        </div>
        <div className="flex gap-4 text-sm">
          {(["following", "followers"] as const).map((k) => (
            <Link key={k} href={`/${user.username}/${k}`} className="hover:underline">
              <span className="font-bold">{formatNumber(follow[`${k}Count`])}</span>{" "}
              <span className={MUTED}>{t(`common.${k}`)}</span>
            </Link>
          ))}
        </div>
      </div>
      <Tabs
        tabs={(["posts", "replies", "media", "likes"] as const).map(
          (k) => [k, t(`profile.${k}`)] as const,
        )}
        tab={tab}
        set={setTab}
      />
      {locked && (
        <div className="p-10 text-center text-muted-foreground border-b border-border">
          <div className="text-lg font-bold mb-2">{t("profile.privateTitle")}</div>
          <p className="text-sm">{t("profile.privateNote")}</p>
        </div>
      )}
      <div key={tab}>
        {list &&
          (!list.length ? (
            <div className={NOTE}>
              {t(
                tab === "replies"
                  ? "profile.noReplies"
                  : tab === "media"
                    ? "profile.noMedia"
                    : tab === "likes"
                      ? "profile.noLikes"
                      : "profile.noPosts",
              )}
            </div>
          ) : (
            list.map((p: Post & { parent_post?: Post }) =>
              tab === "replies" ? (
                <div key={p.id} className="border-b border-border">
                  {p.parent_post && card(p.parent_post, { down: true, open: true })}
                  {card({ ...p, comments_count: 0 }, { up: !!p.parent_post, open: true })}
                </div>
              ) : (
                card(
                  { ...p, poll: null, boosted_until: null },
                  {},
                  p.reposted_by_user_id ? `repost-${p.id}-${p.reposted_by_user_id}` : p.id,
                )
              ),
            )
          ))}
      </div>
    </div>
  );
}
