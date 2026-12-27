"use client";

import {
  BarChart2,
  Bookmark,
  FolderPlus,
  Heart,
  Link2,
  Mail,
  MessageCircle,
  Pencil,
  Repeat2,
  Search,
  ThumbsDown,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";

import type { GET as BookmarksFoldersRoute } from "@/app/api/bookmarks/folders/route";
import type { GET as UsersSearchRoute } from "@/app/api/users/search/route";
import { Avatar, ITEM, stop, useOutside } from "@/components/base";
import { authHeaders, getJson, jsonHeaders, send, json } from "@/lib/apiAuth";
import { copyToClipboard } from "@/lib/clipboard";
import type { Author } from "@/lib/contentTypes";
import { detached } from "@/lib/detached";
import { ago, formatCount } from "@/lib/utils/format";

export type Reaction = "like" | "dislike" | "retweet" | "bookmark";
export type Reactions = Record<"likes_count" | "retweets_count", number> & {
  dislikes_count?: number;
} & Partial<Record<"isLiked" | "isDisliked" | "isRetweeted" | "isBookmarked", boolean>>;
export const FLAG = {
  like: "isLiked",
  dislike: "isDisliked",
  retweet: "isRetweeted",
  bookmark: "isBookmarked",
} as const;
export const updateReaction = <T extends Reactions>(x: T, k: Reaction, on: boolean): T => {
  const n = on ? 1 : -1;
  if (k === "bookmark") return { ...x, isBookmarked: on };
  if (k === "retweet") return { ...x, isRetweeted: on, retweets_count: x.retweets_count + n };
  const other = k === "like" ? "dislike" : "like",
    clear = on && x[FLAG[other]];
  return {
    ...x,
    [FLAG[k]]: on,
    [k + "s_count"]: (x[`${k}s_count`] ?? 0) + n,
    ...(clear && {
      [FLAG[other]]: false,
      [other + "s_count"]: Math.max(0, (x[`${other}s_count`] ?? 0) - 1),
    }),
  };
};
export const Byline = ({ p }: { p: Author & { created_at: string } }) => (
  <>
    <span className="text-muted-foreground truncate">@{p.username}</span>
    <span className="text-muted-foreground">·</span>
    <span className="text-muted-foreground whitespace-nowrap" suppressHydrationWarning>
      {ago(p.created_at)}
    </span>
  </>
);

type User = Author & { id: number };
type Folder = { id: number; name: string; bookmark_count: number };
class Refused extends Error {}
function Share({
  big,
  postId,
  text,
  path = "/post/" + postId,
}: {
  big?: boolean;
  postId: number;
  text: string;
  path?: string | undefined;
}) {
  const [open, setOpen] = useState(false),
    [mode, setMode] = useState<"dm" | "folder" | null>(null),
    [query, setQuery] = useState(""),
    [users, setUsers] = useState<User[]>([]),
    [folders, setFolders] = useState<Folder[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    ref = useOutside(open, setOpen);
  useEffect(() => {
    if (mode !== "dm") return;
    const q = query.trim();
    // oxlint-disable-next-line react/set-state-in-effect
    if (!q) return setUsers([]);
    let live = true;
    const timer = setTimeout(
      detached(async () => {
        try {
          const d = await getJson<typeof UsersSearchRoute>(
            `/api/users/search?q=${encodeURIComponent(q)}&limit=8`,
            {
              headers: authHeaders(),
            },
          );
          if (live && d) setUsers(d);
        } catch (e) {
          console.error("Failed to search users:", e);
        }
      }),
      300,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [mode, query]);
  useEffect(() => {
    if (mode === "folder" && localStorage.userId)
      getJson<typeof BookmarksFoldersRoute>(
        "/api/bookmarks/folders?userId=" + localStorage.userId,
        {
          headers: authHeaders(),
        },
      )
        .then((d) => {
          if (d) setFolders(d);
        })
        .catch((e: unknown) => console.error("Failed to fetch folders:", e));
  }, [mode]);
  const go = (next: typeof mode) => {
      setMode(next);
      setQuery("");
      setUsers([]);
      setError("");
    },
    url = () => window.location.origin + path,
    short = text.length > 50 ? text.slice(0, 50) + "..." : text,
    intent = (site: string) => () => {
      window.open(`${site}?text=${encodeURIComponent(short + "\n" + url())}`, "_blank");
      setOpen(false);
    },
    attempt = async (failed: string, log: string, f: () => Promise<string>) => {
      setBusy(true);
      setError("");
      try {
        const done = await f();
        go(null);
        alert(done);
      } catch (e) {
        if (e instanceof Refused) return setError(e.message);
        console.error(log, e);
        setError(failed);
      } finally {
        setBusy(false);
      }
    },
    call = async (to: string, body: unknown, failed: string, method?: string) => {
      const res = await send(to, body, method, jsonHeaders()),
        data = await json<{ error?: string; conversationId?: number }>(res).catch(() => null);
      if (!res.ok) throw new Refused(data?.error || failed);
      return data;
    },
    sendDM = (u: User) => {
      const userId = Number(localStorage.userId),
        failed = "メッセージの送信に失敗しました";
      if (!userId) return setError("ログインが必要です");
      void attempt(failed, "Failed to send DM:", async () => {
        const created = await call(
          "/api/messages",
          { userId, participantId: u.id },
          "会話の作成に失敗しました",
        );
        await call(`/api/messages/${created?.conversationId}`, { userId, content: url() }, failed);
        return u.display_name + " さんにポストを送信しました";
      });
    },
    file = (folderId: number | null) => {
      const failed = "フォルダへの追加に失敗しました";
      void attempt(failed, "Failed to add bookmark to folder:", async () => {
        await call(`/api/posts/${postId}/bookmark/folder`, { folderId }, failed, "PATCH");
        return folderId === null ? "フォルダから外しました" : "フォルダに追加しました";
      });
    };
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={
          big
            ? "group flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors p-2"
            : "group rounded-full p-2 text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
        }
        aria-label="共有"
      >
        <Upload className={big ? "h-[22px] w-[22px]" : "h-[18px] w-[18px]"} />
      </button>
      {open && (
        <div
          ref={ref}
          className="absolute right-0 bottom-full mb-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap min-w-[280px] max-w-[calc(100vw-2rem)] dropdown-menu"
        >
          <button
            type="button"
            onClick={async () => {
              if (!(await copyToClipboard(url()))) return alert("コピーに失敗しました");
              alert("リンクをコピーしました");
              setOpen(false);
            }}
            className={ITEM}
          >
            <Link2 className="h-5 w-5 flex-shrink-0" />
            リンクをコピー
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!navigator.share)
                return alert("この機能はお使いのブラウザでサポートされていません");
              try {
                await navigator.share({ title: "Musetterのポスト", text: short, url: url() });
                setOpen(false);
              } catch {}
            }}
            className={ITEM}
          >
            <Upload className="h-5 w-5 flex-shrink-0" />
            その他の方法でポストを共有...
          </button>
          <button
            type="button"
            onClick={intent("https://twitter.com/intent/tweet")}
            className={ITEM}
          >
            <svg className="h-5 w-5 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
            Xで共有
          </button>
          <button
            type="button"
            onClick={intent("https://bsky.app/intent/compose")}
            className={ITEM}
          >
            <svg className="h-5 w-5 flex-shrink-0" viewBox="0 0 600 530" fill="currentColor">
              <path d="m135.72 44.03c66.496 49.921 138.02 151.14 164.28 205.46 26.262-54.316 97.782-155.54 164.28-205.46 47.98-36.021 125.72-63.892 125.72 24.795 0 17.712-10.155 148.79-16.111 170.07-20.703 73.984-96.144 92.854-163.25 81.433 117.3 19.964 147.1 73.86 82.6 147.5-49.6 56.7-124.9 27.1-160.8-14.4-35.9 41.5-111.2 71.1-160.8 14.4-64.5-73.6-34.7-127.5 82.6-147.5-67.1 11.4-142.5-7.4-163.25-81.433-5.956-21.282-16.111-152.36-16.111-170.07 0-88.687 77.742-60.816 125.72-24.795z" />
            </svg>
            Blueskyで共有
          </button>
          <button
            type="button"
            onClick={() => {
              go("dm");
              setOpen(false);
            }}
            className={ITEM}
          >
            <Mail className="h-5 w-5 flex-shrink-0" />
            ダイレクトメッセージで送信
          </button>
          {path === "/post/" + postId && (
            <button
              type="button"
              onClick={() => {
                go("folder");
                setOpen(false);
              }}
              className={ITEM}
            >
              <FolderPlus className="h-5 w-5 flex-shrink-0" />
              ブックマークフォルダに追加
            </button>
          )}
        </div>
      )}
      {mode && (
        <div
          key={mode}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50"
          onClick={() => go(null)}
        >
          <div className="bg-background rounded-2xl w-full max-w-md mx-4 p-6" onClick={stop}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold">
                {mode === "dm" ? "ダイレクトメッセージで送信" : "ブックマークフォルダに追加"}
              </h2>
              <button
                type="button"
                onClick={() => go(null)}
                className="p-2.5 rounded-full hover:bg-secondary"
                aria-label="閉じる"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {mode === "dm" && (
              <div className="relative mb-3">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="ユーザーを検索"
                  className="w-full bg-secondary rounded-full py-2 pl-9 pr-4 text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  autoFocus
                />
              </div>
            )}
            {error && <p className="text-sm text-red-500 mb-2">{error}</p>}
            <div className="max-h-64 overflow-y-auto">
              {mode === "dm" ? (
                <>
                  {users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => sendDM(u)}
                      disabled={busy}
                      className="flex items-center gap-3 w-full px-2 py-2 rounded-lg hover:bg-secondary/60 disabled:opacity-50 text-left"
                    >
                      <Avatar src={u.avatar_url} c="h-9 w-9 rounded-full object-cover" />
                      <div className="min-w-0">
                        <p className="font-bold truncate">{u.display_name}</p>
                        <p className="text-sm text-muted-foreground truncate">@{u.username}</p>
                      </div>
                    </button>
                  ))}
                  {query.trim() && !users.length && (
                    <p className="text-sm text-muted-foreground px-2 py-3">
                      ユーザーが見つかりません
                    </p>
                  )}
                </>
              ) : (
                <>
                  {!folders.length && (
                    <p className="text-sm text-muted-foreground px-2 py-3">
                      フォルダがありません。ブックマークページで作成できます。
                    </p>
                  )}
                  {folders.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => file(f.id)}
                      disabled={busy}
                      className="flex items-center justify-between gap-3 w-full px-3 py-2 rounded-lg hover:bg-secondary/60 disabled:opacity-50 text-left"
                    >
                      <span className="font-bold truncate">{f.name}</span>
                      <span className="text-xs text-muted-foreground">{f.bookmark_count}</span>
                    </button>
                  ))}
                  {folders.length > 0 && (
                    <button
                      type="button"
                      onClick={() => file(null)}
                      disabled={busy}
                      className="flex items-center gap-2 w-full px-3 py-2 rounded-lg hover:bg-secondary/60 disabled:opacity-50 text-left text-muted-foreground"
                    >
                      フォルダから外す
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const LOOK = {
    like: [Heart, "いいね", "text-pink-500", "hover:text-pink-500", "fill-pink-500"],
    dislike: [ThumbsDown, "タタナイ", "text-red-500", "hover:text-red-500", "fill-red-500"],
    retweet: [Repeat2, "リツイート", "text-green-500", "hover:text-green-500", ""],
    bookmark: [
      Bookmark,
      "ブックマーク",
      "text-[#1d9bf0]",
      "hover:text-primary",
      "fill-[#1d9bf0] stroke-[#1d9bf0]",
    ],
  } as const,
  STAT =
    "group flex items-center text-muted-foreground hover:text-primary transition-colors flex-1",
  MENU =
    "rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap dropdown-menu",
  TRASH = { "aria-label": "返信を削除", title: "返信を削除" };
type Bar = {
  x: Reactions & { id: number; content: string; views_count: number; comments_count?: number };
  postId: number;
  parent?: boolean;
  react: (k: Reaction) => unknown;
  reply: () => void;
};

function Toggle({
  k,
  x,
  big,
  kana,
  tint = "group-hover:bg-red-500/10",
  onClick,
}: {
  k: Reaction;
  x: Reactions;
  big?: boolean;
  kana?: boolean | undefined;
  tint?: string;
  onClick: (e: React.MouseEvent) => void;
}) {
  const [Icon, name, color, hover, fill] = LOOK[k],
    on = !!x[FLAG[k]],
    label = kana ? "ﾀﾀﾅｲ" : name,
    tone = on ? color : "text-muted-foreground " + hover,
    mark = k === "bookmark",
    n = k !== "bookmark" ? (x[`${k}s_count`] ?? 0) : 0,
    icon = (
      <Icon
        className={
          (big ? "h-[22px] w-[22px]" : "h-[18px] w-[18px]") +
          (k === "retweet" ? "" : " " + (on ? fill : ""))
        }
      />
    );
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        big
          ? "group flex items-center gap-2 transition-colors p-2 " + tone
          : mark
            ? `group rounded-full p-2 transition-colors ${tone} hover:bg-primary/10`
            : `group flex items-center transition-colors ${k === "retweet" ? "" : "flex-1 "}${tone}`
      }
      aria-label={k === "retweet" || !on ? label : label + (mark ? "を解除" : "を取り消す")}
      aria-pressed={k === "retweet" ? undefined : on}
    >
      {big || mark ? (
        <>
          {icon}
          {n > 0 && <span className="text-[13px]">{n}</span>}
        </>
      ) : (
        <>
          <div className={"rounded-full p-2 " + tint}>{icon}</div>
          <span className="text-[13px]">{formatCount(n)}</span>
        </>
      )}
    </button>
  );
}
export function ReactionBar({ x, postId, parent, react, reply }: Bar) {
  const [menu, setMenu] = useState(false),
    ref = useOutside(!!parent && menu, setMenu),
    hit = (k: Reaction) => (e: React.MouseEvent) => {
      stop(e);
      react(k);
    };
  return (
    <div className="mt-3 flex items-center -ml-2">
      <button
        type="button"
        onClick={(e) => {
          stop(e);
          reply();
        }}
        className={STAT}
        aria-label="返信"
      >
        <div className="rounded-full p-2 group-hover:bg-primary/10">
          <MessageCircle className="h-[18px] w-[18px]" />
        </div>
        {parent && <span className="text-[13px]">{formatCount(x.comments_count ?? 0)}</span>}
      </button>
      <div className="relative flex-1" ref={ref} onClick={stop}>
        <Toggle
          k="retweet"
          x={x}
          tint="group-hover:bg-green-500/10"
          onClick={() => setMenu(!menu)}
        />
        {menu && (
          <div
            {...(!parent && { "data-comment-retweet-menu": true })}
            className={"absolute left-0 top-full mt-1 " + MENU}
          >
            <button
              type="button"
              onClick={() => {
                react("retweet");
                setMenu(false);
              }}
              className={ITEM}
            >
              <Repeat2 className="h-5 w-5 flex-shrink-0" />
              {x.isRetweeted ? "リポストを取り消す" : "リポスト"}
            </button>
            {parent && (
              <button type="button" onClick={() => setMenu(false)} className={ITEM}>
                <Pencil className="h-5 w-5 flex-shrink-0" />
                引用
              </button>
            )}
          </div>
        )}
      </div>
      <Toggle
        k="like"
        x={x}
        tint={parent ? "group-hover:bg-green-500/10" : "group-hover:bg-pink-500/10"}
        onClick={hit("like")}
      />
      <Toggle k="dislike" x={x} kana={parent} onClick={hit("dislike")} />
      <button type="button" onClick={stop} className={STAT} aria-label="表示">
        <div className="rounded-full p-2 group-hover:bg-primary/10">
          <BarChart2 className="h-[18px] w-[18px]" />
        </div>
        <span className="text-[13px]">{formatCount(x.views_count)}</span>
      </button>
      <div className="flex items-center ml-auto" onClick={stop}>
        <Toggle k="bookmark" x={x} onClick={() => react("bookmark")} />
        <Share postId={postId} text={x.content} path={parent ? undefined : "/comment/" + x.id} />
      </div>
    </div>
  );
}
export function BigReactionBar({
  x,
  postId,
  react,
  reply,
  remove,
}: Bar & { remove?: (() => void) | undefined }) {
  const [menu, setMenu] = useState(false),
    icon = "h-[22px] w-[22px]",
    hit = (k: Reaction) => () => react(k);
  return (
    <div className="flex items-center justify-around py-2 border-y border-border">
      {remove && (
        <button
          type="button"
          onClick={remove}
          className="group flex items-center gap-2 text-muted-foreground hover:text-red-500 transition-colors p-2"
          {...TRASH}
        >
          <Trash2 className={icon} />
        </button>
      )}
      <button
        type="button"
        onClick={reply}
        className="group flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors p-2"
        aria-label="返信"
      >
        <MessageCircle className={icon} />
      </button>
      <div className="relative">
        <Toggle big k="retweet" x={x} onClick={() => setMenu(!menu)} />
        {menu && (
          <div className={"absolute left-1/2 -translate-x-1/2 top-full mt-1 " + MENU}>
            <button
              type="button"
              onClick={async () => {
                if (await react("retweet")) setMenu(false);
              }}
              className={ITEM}
            >
              <Repeat2 className="h-5 w-5 flex-shrink-0" />
              {x.isRetweeted ? "リポストを取り消す" : "リポスト"}
            </button>
          </div>
        )}
      </div>
      <Toggle big k="like" x={x} onClick={hit("like")} />
      <Toggle big k="dislike" x={x} onClick={hit("dislike")} />
      <Toggle big k="bookmark" x={x} onClick={hit("bookmark")} />
      <Share big postId={postId} text={x.content} path={"/comment/" + x.id} />
    </div>
  );
}
