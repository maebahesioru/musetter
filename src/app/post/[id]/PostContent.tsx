"use client";

import { BadgeCheck, Check, Link2, MoreHorizontal, Trash2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import type { GET as PostsCommentsRoute } from "@/app/api/posts/[id]/comments/route";
import type { GET as PostsReplySettingRoute } from "@/app/api/posts/[id]/reply-setting/route";
import type { GET as PostsRoute } from "@/app/api/posts/[id]/route";
import type { GET as UserRoute } from "@/app/api/users/[id]/route";
import { Avatar, useOutside, stop } from "@/components/base";
import { TranslateText } from "@/components/common/TranslateText";
import { XEmbed } from "@/components/common/XEmbed";
import { MediaDisplay } from "@/components/Media";
import { PostBar } from "@/components/PostBar";
import { deletePost, useXPost } from "@/components/PostCard";
import {
  Byline,
  FLAG,
  ReactionBar,
  updateReaction,
  type Reaction,
  type Reactions,
} from "@/components/Reactions";
import { ReplyInput } from "@/components/ReplyInput";
import { LoadingState, NotFoundState, PageHeader, Shell } from "@/components/Shell";
import { HashtagText, PollDisplay, QuotedPostCard, useVote } from "@/components/text";
import { authHeaders, getJson, send, json, type Payload } from "@/lib/apiAuth";
import { copyLocationHandler } from "@/lib/clipboard";
import type { Author, Post } from "@/lib/contentTypes";
import { useAuth } from "@/lib/context/AuthContext";
import { formatCount, formatDate } from "@/lib/utils/format";

type Comment = Author &
  Reactions & {
    id: number;
    content: string;
    image_url?: string | null;
    created_at: string;
    views_count: number;
  };
type Toggle = { want: boolean; on: boolean; n: number };
type Headers = () => Record<string, string>;
const settled = (r: Response) => r.ok || r.status === 400 || r.status === 404;
const settle = async (
  url: string,
  headers: Headers,
  live: { current: Toggle },
  set: (patch: Partial<Toggle>) => void,
): Promise<void> => {
  const { want, on } = live.current;
  if (want === on) return;
  const ok = await fetch(url, {
    method: want ? "POST" : "DELETE",
    headers: headers(),
    keepalive: true,
  }).then(settled, () => false);
  set(ok ? { on: want, n: live.current.n + (want ? 1 : -1) } : { want: live.current.on });
  return settle(url, headers, live, set);
};
const useToggle = (url: string, headers: Headers) => {
  const [v, show] = useState<Toggle>({ want: false, on: false, n: 0 }),
    live = useRef(v),
    busy = useRef(false),
    set = useCallback(
      (patch: Partial<Toggle>) => show((live.current = { ...live.current, ...patch })),
      [show],
    );
  return [
    Math.max(0, v.n + +v.want - +v.on),
    set,
    async (want = !live.current.want) => {
      set({ want });
      if (busy.current) return;
      busy.current = true;
      await settle(url, headers, live, set);
      busy.current = false;
    },
    v.want,
  ] as const;
};

function CommentItem({
  c,
  first,
  postId,
  react,
}: {
  c: Comment;
  first: boolean;
  postId: number;
  react: (k: Reaction) => void;
}) {
  const router = useRouter(),
    open = () => router.push("/comment/" + c.id),
    user = "/" + c.username;
  return (
    <article
      className="border-b border-border px-4 py-3 hover:bg-secondary/50 transition-colors cursor-pointer"
      onClick={open}
    >
      <div className="flex gap-3">
        <div className="flex flex-col items-center flex-shrink-0">
          {first && <div className="w-0.5 h-2 bg-muted-foreground/30 -mt-3" />}
          <Avatar
            src={c.avatar_url}
            alt={c.display_name}
            c="h-10 w-10 rounded-full object-cover cursor-pointer"
            go={user}
          />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 flex-wrap min-w-0">
            <span
              className="font-bold text-foreground hover:underline cursor-pointer truncate"
              onClick={(e) => {
                stop(e);
                router.push(user);
              }}
            >
              {c.display_name}
            </span>
            <Byline p={c} />
          </div>
          <p className="mt-0.5 text-[15px] text-foreground whitespace-pre-wrap leading-normal break-words">
            <HashtagText content={c.content} />
          </p>
          <TranslateText text={c.content} />
          {c.image_url && (
            <div className="mt-2" onClick={stop}>
              <MediaDisplay url={c.image_url} />
            </div>
          )}
          <ReactionBar x={c} postId={postId} react={react} reply={open} />
        </div>
      </div>
    </article>
  );
}

export default function PostDetailPage({ id }: { id: string }) {
  const router = useRouter(),
    { user, getAuthHeaders } = useAuth(),
    api = "/api/posts/" + id,
    [post, setPost] = useState<Post | null>(null),
    [loading, setLoading] = useState(true),
    [avatar, setAvatar] = useState<string | null>(null),
    [comments, setComments] = useState<Comment[]>([]),
    [rule, setRule] = useState("everyone"),
    [own, setOwn] = useState(false),
    [copied, setCopied] = useState(false),
    [menu, setMenu] = useState(false),
    ref = useOutside(menu, setMenu),
    input = useRef<HTMLInputElement>(null),
    x = useXPost(post?.content ?? ""),
    voting = useVote(
      +id,
      "ログインしてください",
      "投票に失敗しました",
      (poll) => setPost((p) => p && { ...p, poll }),
      true,
    ),
    [likes, setLike, like, liked] = useToggle(api + "/like", getAuthHeaders),
    [, setDislike, dislike] = useToggle(api + "/dislike", getAuthHeaders),
    [retweets, setRetweet, retweet] = useToggle(api + "/retweet", getAuthHeaders),
    [, setBookmark, bookmark] = useToggle(api + "/bookmark", getAuthHeaders);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        /^(INPUT|TEXTAREA)$/.test(el?.tagName ?? "") ||
        el?.isContentEditable ||
        !post
      )
        return;
      const k = e.key.toLowerCase(),
        toggles: Record<string, () => unknown> = { l: like, t: retweet, b: bookmark };
      if (k !== "r" && !(k in toggles)) return;
      e.preventDefault();
      if (k === "r") return input.current?.focus();
      if (k === "l" && !liked) void dislike(false);
      if (user) toggles[k]?.();
      else alert("ログインしてください");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useEffect(() => {
    void (async () => {
      const { userId } = localStorage,
        q = userId ? "?userId=" + userId : "";
      try {
        const [a, b] = await Promise.all([
          fetch(api + q, { headers: authHeaders() }),
          fetch(`${api}/comments${q}`, { headers: authHeaders() }),
        ]);
        if (a.ok) {
          const p = await json<Payload<typeof PostsRoute>>(a);
          setPost(p);
          if (p.user_id === Number(userId)) setOwn(true);
        }
        if (b.ok) setComments(await json<Payload<typeof PostsCommentsRoute>>(b));
        try {
          setRule(
            (await getJson<typeof PostsReplySettingRoute>(api + "/reply-setting"))?.replySetting ||
              "everyone",
          );
        } catch {}
        if (!userId) return;
        const [me, l, d, m, r] = await Promise.all(
          [
            "/api/users/" + userId,
            ...["like", "dislike", "bookmark", "retweet"].map((k) => `${api}/${k}${q}`),
          ].map((u) => fetch(u)),
        );
        if (me?.ok) setAvatar((await json<Payload<typeof UserRoute>>(me)).avatar_url);
        await Promise.all(
          (
            [
              [l, "liked", setLike],
              [m, "bookmarked", setBookmark],
              [r, "retweeted", setRetweet],
              [d, "disliked", setDislike],
            ] as const
          ).map(async ([res, k, set]) => {
            if (!res?.ok) return;
            const on = !!(await json<Record<string, boolean>>(res))[k];
            set({ want: on, on });
          }),
        );
      } catch (error) {
        console.error("Failed to fetch data:", error);
      } finally {
        setLoading(false);
      }
    })();
  }, [api, setLike, setDislike, setBookmark, setRetweet]);
  useEffect(() => {
    if (post) setLike({ n: Math.max(0, post.likes_count) });
  }, [post, setLike]);
  if (loading) return <LoadingState />;
  if (!post) return <NotFoundState message="ポストが見つかりません" />;
  const { username, display_name: name } = post,
    home = "/" + username,
    tip = copied ? "リンクをコピーしました" : "ポストのリンクをコピー",
    ICON = "rounded-full p-2 hover:bg-secondary transition-colors text-muted-foreground",
    react = async (c: Comment, k: Reaction) => {
      if (!user) return alert("ログインしてください");
      const was = !!c[FLAG[k]],
        apply = (on: boolean) =>
          setComments((all) => all.map((y) => (y.id === c.id ? updateReaction(y, k, on) : y)));
      apply(!was);
      try {
        if (
          !settled(
            await fetch(`/api/comments/${c.id}/${k}`, {
              method: was ? "DELETE" : "POST",
              headers: getAuthHeaders(),
              keepalive: true,
            }),
          )
        )
          apply(was);
      } catch (e) {
        console.error("Comment action error:", e);
        apply(was);
      }
    };
  return (
    <Shell>
      <PageHeader title="ポスト" />
      <div className="px-4 py-3">
        <div className="flex items-start justify-between mb-3">
          <div className="flex gap-3">
            <div className="relative flex flex-col items-center flex-shrink-0">
              <Avatar
                src={post.avatar_url}
                alt={name}
                c="h-10 w-10 rounded-full object-cover cursor-pointer"
                go={home}
              />
              {comments.length > 0 && (
                <div className="w-0.5 bg-muted-foreground/30 flex-1 mt-1 min-h-[calc(100%-44px)]" />
              )}
            </div>
            <div>
              <span
                className="font-bold text-foreground hover:underline cursor-pointer flex items-center gap-1"
                onClick={() => router.push(home)}
              >
                {name}
                {post.is_verified === 1 && (
                  <BadgeCheck className="h-[18px] w-[18px] text-[#1d9bf0] fill-[#1d9bf0]" />
                )}
              </span>
              <p className="text-muted-foreground text-sm">@{username}</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={copyLocationHandler(setCopied)}
              className={ICON}
              aria-label={tip}
              title={tip}
            >
              {copied ? <Check className="h-5 w-5 text-primary" /> : <Link2 className="h-5 w-5" />}
            </button>
            {own && (
              <div className="relative" ref={ref}>
                <button
                  type="button"
                  onClick={() => setMenu(!menu)}
                  className={ICON}
                  aria-label="その他"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </button>
                {menu && (
                  <div className="absolute right-0 top-full z-50 mt-1 min-w-[260px] max-w-[calc(100vw-2rem)] whitespace-nowrap rounded-xl border border-border bg-background py-2 shadow-[0_0_15px_rgba(0,0,0,0.2)] dropdown-menu">
                    <button
                      type="button"
                      onClick={() => {
                        setMenu(false);
                        void deletePost(
                          post.id,
                          "このポストを削除しますか？",
                          "削除に失敗しました",
                          () => router.push("/home"),
                        );
                      }}
                      className="flex w-full items-center gap-3 px-4 py-3 text-[15px] font-bold text-destructive transition-colors hover:bg-secondary/50"
                    >
                      <Trash2 className="h-5 w-5 flex-shrink-0" />
                      削除
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        {x.body && (
          <>
            <p className="text-[17px] text-foreground whitespace-pre-wrap leading-relaxed mb-4 break-words">
              <HashtagText content={x.text} />
            </p>
            <TranslateText text={x.text} className="-mt-3 mb-4" />
          </>
        )}
        {x.ref && (
          <div className="mb-4">
            <XEmbed id={x.ref.id} breakout={false} bare={x.bare} onState={x.onState} />
          </div>
        )}
        {post.poll && (
          <div className="mb-4">
            <PollDisplay poll={post.poll} {...voting} />
          </div>
        )}
        {post.image_url && x.media && (
          <div className="mb-4">
            <MediaDisplay url={post.image_url} alt={post.image_alt} />
          </div>
        )}
        {post.quoted_post && (
          <div className="mb-4">
            <QuotedPostCard post={post.quoted_post} time={false} />
          </div>
        )}
        <div className="flex items-center gap-1 text-muted-foreground text-[15px] mb-3 border-b border-border pb-3">
          <span>{formatDate(post.created_at)}</span>
          <span>·</span>
          <span className="font-bold text-foreground">{formatCount(post.views_count) || "0"}</span>
          <span>件の表示</span>
        </div>
        <PostBar
          big
          id={post.id}
          name={name}
          comments={post.comments_count ?? 0}
          retweets={retweets}
          likes={likes}
          views={post.views_count}
        />
        {rule !== "everyone" && (
          <div className="bg-[#1d3a5c] rounded-2xl p-3 my-3">
            <div className="flex items-start gap-3">
              <div className="bg-[#1d9bf0] rounded-full p-2">
                <Users className="h-4 w-4 text-white" />
              </div>
              <div>
                <p className="font-bold text-white text-[15px]">返信できます</p>
                <p className="text-[#8b98a5] text-[13px]">
                  @{username}
                  {rule === "following"
                    ? "さんがフォローしているか@ポストしたアカウントが返信できます"
                    : "さんが@ポストしたアカウントのみ返信できます"}
                </p>
              </div>
            </div>
          </div>
        )}
        <ReplyInput
          ref={input}
          avatar={avatar}
          send={(content) =>
            user
              ? send(api + "/comments", { content }, "POST", {
                  "Content-Type": "application/json",
                  ...getAuthHeaders(),
                })
              : undefined
          }
          done={(c: Comment) => {
            setComments((all) => [...all, c]);
            setPost({ ...post, comments_count: (post.comments_count ?? 0) + 1 });
          }}
        />
        {comments.length > 0 && (
          <div>
            {comments.map((c, i) => (
              <CommentItem
                key={c.id}
                c={c}
                first={!i}
                postId={post.id}
                react={(k) => react(c, k)}
              />
            ))}
          </div>
        )}
      </div>
    </Shell>
  );
}
