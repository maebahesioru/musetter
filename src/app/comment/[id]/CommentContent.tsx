"use client";

import { Check, MoreHorizontal, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { GET as CommentsRepliesRoute } from "@/app/api/comments/[id]/replies/route";
import type { GET as CommentsRoute } from "@/app/api/comments/[id]/route";
import type { GET as PostsBookmarkRoute } from "@/app/api/posts/[id]/bookmark/route";
import type { GET as PostsLikeRoute } from "@/app/api/posts/[id]/like/route";
import type { GET as UserRoute } from "@/app/api/users/[id]/route";
import { Avatar } from "@/components/base";
import { MediaDisplay } from "@/components/Media";
import {
  BigReactionBar,
  Byline,
  FLAG,
  ReactionBar,
  updateReaction,
  type Reaction,
  type Reactions,
} from "@/components/Reactions";
import { ReplyInput } from "@/components/ReplyInput";
import { LoadingState, NotFoundState, PageHeader, Shell } from "@/components/Shell";
import { authHeaders, getJson, jsonHeaders, send, json, type Payload } from "@/lib/apiAuth";
import { copyLocationHandler } from "@/lib/clipboard";
import type { Author } from "@/lib/contentTypes";
import { formatCount, formatDate } from "@/lib/utils/format";

type Reply = Author & {
  id: number;
  user_id: number;
  content: string;
  created_at: string;
  image_url?: string | null;
};
type Parent = Author &
  Reactions & {
    id: number;
    content: string;
    created_at: string;
    comments_count?: number;
    views_count: number;
  };
type Comment = Reply & Parent & { post_id: number; parent_post?: Parent | undefined };
const FAILED = "返信の削除に失敗しました";
const remove = async (path: string, log: string, done: () => void) => {
  if (!confirm("この返信を削除しますか？")) return;
  try {
    const res = await fetch("/api/comments/" + path, { method: "DELETE", headers: authHeaders() });
    if (res.ok) done();
    else alert((await json<{ error?: string }>(res).catch(() => null))?.error || FAILED);
  } catch (e) {
    console.error(log, e);
    alert(FAILED);
  }
};

function ReplyItem({ r, onDelete }: { r: Reply; onDelete?: (() => void) | undefined }) {
  return (
    <article className="border-b border-border px-4 py-3 hover:bg-secondary/50 transition-colors">
      <div className="flex gap-3">
        <Avatar
          src={r.avatar_url}
          alt={r.display_name}
          c="h-10 w-10 rounded-full object-cover cursor-pointer"
          go={"/" + r.username}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 flex-wrap min-w-0">
            <span className="font-bold text-foreground hover:underline cursor-pointer truncate">
              {r.display_name}
            </span>
            <Byline p={r} />
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="ml-auto rounded-full p-1 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors"
                aria-label="返信を削除"
                title="返信を削除"
              >
                <Trash2 className="h-[16px] w-[16px]" />
              </button>
            )}
          </div>
          <p className="mt-0.5 text-[15px] text-foreground whitespace-pre-wrap">{r.content}</p>
          {r.image_url && (
            <div className="mt-2">
              <MediaDisplay url={r.image_url} />
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export default function CommentDetailPage({ id }: { id: string }) {
  const router = useRouter(),
    [comment, setComment] = useState<Comment | null>(null),
    [me, setMe] = useState<number | null>(null),
    [replies, setReplies] = useState<Reply[]>([]),
    [loading, setLoading] = useState(true),
    [avatar, setAvatar] = useState<string | null>(null),
    [parent, setParent] = useState<Parent | null>(null),
    [copied, setCopied] = useState(false),
    input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void (async () => {
      const { userId } = localStorage,
        q = "?userId=" + userId,
        api = "/api/comments/" + id;
      setMe(parseInt(userId ?? ""));
      try {
        const [a, b] = await Promise.all([
          fetch(userId ? api + q : api),
          fetch(api + "/replies", { headers: authHeaders() }),
        ]);
        if (a.ok) {
          const c: Comment = await json<Payload<typeof CommentsRoute>>(a);
          setComment(c);
          if (c.parent_post) {
            if (userId) {
              const [like, mark] = await Promise.all([
                fetch(`/api/posts/${c.post_id}/like${q}`),
                fetch(`/api/posts/${c.post_id}/bookmark${q}`),
              ]);
              if (like.ok)
                c.parent_post.isLiked = (await json<Payload<typeof PostsLikeRoute>>(like)).liked;
              if (mark.ok)
                c.parent_post.isBookmarked = (
                  await json<Payload<typeof PostsBookmarkRoute>>(mark)
                ).bookmarked;
            }
            setParent(c.parent_post);
          }
        }
        if (b.ok) setReplies(await json<Payload<typeof CommentsRepliesRoute>>(b));
        if (userId)
          setAvatar((await getJson<typeof UserRoute>("/api/users/" + userId))?.avatar_url ?? null);
      } catch {
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);
  if (loading) return <LoadingState />;
  if (!comment) return <NotFoundState message="返信が見つかりません" />;
  const { username, display_name: name, post_id: post } = comment,
    home = "/" + username,
    tip = copied ? "リンクをコピーしました" : "返信のリンクをコピー",
    react = async (k: Reaction, x: Reactions = comment) => {
      const { userId } = localStorage;
      if (!userId) return alert("ログインしてください");
      try {
        const on = !x[FLAG[k]];
        if (
          (
            await send(
              `/api/${x === comment ? "comments/" + comment.id : "posts/" + post}/${k}`,
              { userId: parseInt(userId) },
              on ? "POST" : "DELETE",
              jsonHeaders(),
            )
          ).ok
        )
          if (x === comment) setComment(updateReaction(comment, k, on));
          else if (parent) setParent(updateReaction(parent, k, on));
      } catch {}
      return true;
    },
    reply = () => input.current?.focus();
  return (
    <Shell>
      <PageHeader title="返信" />
      {parent && (
        <article
          className="px-4 pt-3 pb-0 hover:bg-secondary/50 transition-colors cursor-pointer"
          onClick={() => router.push("/post/" + post)}
        >
          <div className="flex gap-3">
            <div className="relative flex flex-col items-center flex-shrink-0">
              <Avatar src={parent.avatar_url} alt={parent.display_name} />
              <div className="w-0.5 flex-1 bg-muted-foreground/30 mt-1 min-h-[calc(100%+12px)]" />
            </div>
            <div className="flex-1 min-w-0 pb-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1 flex-wrap min-w-0">
                  <span className="font-bold text-foreground truncate">{parent.display_name}</span>
                  <Byline p={parent} />
                </div>
                <MoreHorizontal className="h-5 w-5 text-muted-foreground" />
              </div>
              <p className="mt-0.5 text-[15px] text-foreground whitespace-pre-wrap leading-normal break-words">
                {parent.content}
              </p>
              <ReactionBar
                parent
                x={parent}
                postId={post}
                react={(k) => react(k, parent)}
                reply={() => router.push("/post/" + post)}
              />
            </div>
          </div>
        </article>
      )}
      <div className="px-4 py-3">
        <div className="flex items-start justify-between mb-3">
          <div className="flex gap-3">
            <div className="flex flex-col items-center">
              {parent && <div className="w-0.5 h-3 bg-muted-foreground/30 -mt-3" />}
              <Avatar
                src={comment.avatar_url}
                alt={name}
                c="h-10 w-10 rounded-full object-cover cursor-pointer"
                go={home}
              />
            </div>
            <div className={parent ? "pt-0" : ""}>
              <span
                className="font-bold text-foreground hover:underline cursor-pointer"
                onClick={() => router.push(home)}
              >
                {name}
              </span>
              <p className="text-muted-foreground text-sm">@{username}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={copyLocationHandler(setCopied)}
            className="rounded-full p-2 hover:bg-secondary transition-colors text-muted-foreground"
            aria-label={tip}
            title={tip}
          >
            {copied ? (
              <Check className="h-5 w-5 text-primary" />
            ) : (
              <MoreHorizontal className="h-5 w-5" />
            )}
          </button>
        </div>
        <p className="text-[17px] text-foreground whitespace-pre-wrap leading-relaxed mb-4">
          {comment.content}
        </p>
        {comment.image_url && (
          <div className="mb-4">
            <MediaDisplay url={comment.image_url} />
          </div>
        )}
        <div className="flex items-center gap-1 text-muted-foreground text-[15px] mb-3 pb-3">
          <span>{formatDate(comment.created_at)}</span>
          <span>·</span>
          <span className="font-bold text-foreground">
            {formatCount(comment.views_count) || "0"}
          </span>
          <span>件の表示</span>
        </div>
        <BigReactionBar
          x={comment}
          postId={post}
          react={react}
          reply={reply}
          remove={
            comment.user_id === me
              ? () =>
                  remove(String(comment.id), "Failed to delete comment:", () =>
                    router.push("/post/" + post),
                  )
              : undefined
          }
        />
        <ReplyInput
          ref={input}
          avatar={avatar}
          soft
          send={(content) =>
            localStorage.userId
              ? send(
                  `/api/comments/${id}/replies`,
                  { userId: parseInt(localStorage.userId), content },
                  "POST",
                  jsonHeaders(),
                )
              : undefined
          }
          done={(r: Reply) => setReplies((all) => [...all, r])}
        />
        {replies.length > 0 && (
          <div>
            {replies.map((r) => (
              <ReplyItem
                key={r.id}
                r={r}
                onDelete={
                  r.user_id === me
                    ? () =>
                        remove(
                          `${comment.id}/replies?replyId=${r.id}`,
                          "Failed to delete reply:",
                          () => setReplies((all) => all.filter((y) => y.id !== r.id)),
                        )
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </div>
    </Shell>
  );
}
