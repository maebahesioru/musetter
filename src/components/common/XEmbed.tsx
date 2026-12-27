import { BadgeCheck, Bookmark, Eye, Heart, MessageCircle, Play, Repeat2 } from "lucide-react";
import { useEffect, useState } from "react";

import type { XMedia, XTweet, GET as TweetRoute } from "@/app/api/xembed/[id]/route";
import { keyed, stop } from "@/components/base";
import { getJson } from "@/lib/apiAuth";

const cache = new Map<string, XTweet>(),
  dead = new Set<string>(),
  link = { target: "_blank", rel: "noopener noreferrer", onClick: stop },
  CROP = "h-full w-full object-cover",
  BARS = (
    <>
      <div className="h-3.5 w-full rounded bg-secondary" />
      <div className="h-3.5 w-2/3 rounded bg-secondary" />
    </>
  );
const photo = (url: string, size: string) => {
  try {
    const u = new URL(url);
    u.searchParams.set("name", size);
    return u.toString();
  } catch {
    return url;
  }
};
const thumb = (m: XMedia, size: string, small = "small") =>
  m.type === "photo" ? photo(m.url, size) : m.thumbnail && photo(m.thumbnail, small);
const count = (n: number) =>
  n
    ? new Intl.NumberFormat("ja-JP", { notation: "compact", maximumFractionDigits: 1 }).format(n)
    : "0";
const date = (iso: string | null, long?: boolean) => {
  const d = new Date(iso ?? NaN);
  return !iso || Number.isNaN(+d)
    ? ""
    : long
      ? d.toLocaleString("ja-JP", {
          year: "numeric",
          month: "long",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : d.toLocaleDateString("ja-JP", {
          year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
          month: "short",
          day: "numeric",
        });
};
const Remote = ({
  src,
  alt = "",
  c,
  lazy = true,
}: {
  src: string;
  alt?: string | null;
  c: string;
  lazy?: boolean;
}) => (
  <img
    src={src}
    alt={alt || ""}
    loading={lazy ? "lazy" : undefined}
    referrerPolicy="no-referrer"
    className={c}
  />
);
const Check = ({ c }: { c: string }) => (
  <BadgeCheck className={c + " shrink-0 fill-[#1d9bf0] text-[#1d9bf0]"} />
);
const XLogo = ({ c }: { c: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={c} fill="currentColor">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);
const linkify = (text: string) =>
  keyed(text.split(/(https?:\/\/[^\s]+|@[A-Za-z0-9_]{1,20}|#[\p{L}\p{N}_]+)/gu), String).map(
    ([key, s], i) =>
      !s ? null : i % 2 || /^https?:\/\//.test(s) ? (
        s[0] === "#" ? (
          <a
            key={key}
            href={"/hashtag/" + encodeURIComponent(s.slice(1))}
            onClick={stop}
            className="text-primary hover:underline"
          >
            {s}
          </a>
        ) : (
          <a
            key={key}
            href={s[0] === "@" ? "https://x.com/" + s.slice(1) : s}
            {...link}
            className={"text-primary hover:underline" + (s[0] === "@" ? "" : " break-all")}
          >
            {s.replace(/^https?:\/\/(?:www\.)?/, "")}
          </a>
        )
      ) : (
        <span key={key}>{s}</span>
      ),
  );

function MediaGrid({ media, url }: { media: XMedia[]; url: string }) {
  const n = media.length,
    [m] = media;
  if (!m) return null;
  if (n === 1)
    return m.type === "photo" ? (
      <a href={url} {...link} className="mt-2 block border-y border-border/70">
        <Remote src={photo(m.url, "large")} alt={m.alt} c="max-h-[480px] w-full object-cover" />
      </a>
    ) : (
      <div className="mt-2 border-y border-border/70 bg-black">
        <video
          src={m.url}
          poster={m.thumbnail ? photo(m.thumbnail, "large") : undefined}
          controls
          playsInline
          preload="none"
          onClick={stop}
          className="max-h-[480px] w-full"
        />
      </div>
    );
  return (
    <a
      href={url}
      {...link}
      className={
        "mt-2 grid gap-[2px] bg-border/70 " +
        (n === 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2")
      }
    >
      {keyed(media.slice(0, 4), (x) => x.url).map(([key, x], i) => {
        const src = thumb(x, "large");
        return (
          <div key={key} className="relative overflow-hidden bg-secondary aspect-square">
            {src && <Remote src={src} alt={x.alt} c={CROP} />}
            {x.type !== "photo" && (
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white">
                  <Play className="h-5 w-5 fill-current" />
                </span>
              </div>
            )}
            {!!x.duration && (
              <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[11px] text-white">
                {Math.floor(x.duration / 60)}:{String(Math.floor(x.duration % 60)).padStart(2, "0")}
              </span>
            )}
            {i === 3 && n > 4 && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-xl font-bold text-white">
                +{n - 4}
              </div>
            )}
          </div>
        );
      })}
    </a>
  );
}
function Quote({ tweet: { url, author, createdAt, text, media } }: { tweet: XTweet }) {
  const src = media[0] && thumb(media[0], "small");
  return (
    <a
      href={url}
      {...link}
      className="mx-4 mb-1 mt-2 block rounded-xl border border-border p-3 transition-colors hover:bg-secondary/40"
    >
      <div className="flex items-center gap-1.5 text-sm">
        {author?.avatar && (
          <Remote src={author.avatar} lazy={false} c="h-5 w-5 rounded-full object-cover" />
        )}
        <span className="truncate font-bold text-foreground">{author?.name || ""}</span>
        {author?.verified && <Check c="h-[14px] w-[14px]" />}
        <span className="truncate text-muted-foreground">@{author?.screenName || ""}</span>
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">{date(createdAt)}</span>
      </div>
      <div className="mt-1 flex gap-3">
        <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm leading-snug text-foreground line-clamp-4">
          {text}
        </p>
        {src && <Remote src={src} c="h-20 w-20 shrink-0 rounded-lg object-cover" />}
      </div>
    </a>
  );
}

export function XEmbed({
  id,
  breakout = true,
  bare,
  onState,
}: {
  id: string;
  breakout?: boolean;
  bare?: boolean;
  onState: (state: "ok" | "fail") => void;
}) {
  const [tweet, setTweet] = useState(cache.get(id)),
    [failed, setFailed] = useState(dead.has(id)),
    loading = !tweet && !failed;
  useEffect(() => {
    let live = true;
    if (cache.has(id) || dead.has(id)) {
      // oxlint-disable-next-line react/set-state-in-effect
      setTweet(cache.get(id));
      setFailed(dead.has(id));
    } else
      void getJson<typeof TweetRoute>("/api/xembed/" + id)
        .catch(() => null)
        .then((x) => {
          if (x?.id) cache.set(id, x);
          else dead.add(id);
          if (!live) return;
          if (x?.id) setTweet(x);
          else setFailed(true);
        });
    return () => {
      live = false;
    };
  }, [id]);
  useEffect(() => {
    if (!loading) onState(failed || !tweet ? "fail" : "ok");
  }, [loading, failed, tweet, onState]);
  const card = bare
    ? "mt-0.5"
    : breakout
      ? "-ml-[52px] -mr-4 mt-3 overflow-hidden border-y border-border bg-background transition-colors sm:rounded-xl sm:border sm:shadow-sm"
      : "mt-3 overflow-hidden rounded-xl border border-border bg-background transition-colors shadow-sm";
  if (loading)
    return bare ? (
      <div className="mt-1 animate-pulse space-y-2">{BARS}</div>
    ) : (
      <div className={card + " animate-pulse"}>
        <div className="flex items-center gap-3 px-4 py-3">
          <div className="h-10 w-10 shrink-0 rounded-full bg-secondary" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 w-32 rounded bg-secondary" />
            <div className="h-3 w-20 rounded bg-secondary" />
          </div>
        </div>
        <div className="space-y-2 px-4 pb-4">{BARS}</div>
      </div>
    );
  if (failed || !tweet)
    return (
      <a
        href={"https://x.com/i/status/" + id}
        {...link}
        className={
          bare
            ? "mt-2 flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
            : (breakout
                ? "-ml-[52px] -mr-4 mt-2 flex items-center gap-2 border-y border-border px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-secondary/40 sm:rounded-xl sm:border"
                : "mt-2 flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-secondary/40") +
              " justify-between"
        }
      >
        <XLogo c={bare ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} />
        <span className="truncate">x.com/i/status/{id}</span>
        <span className={bare ? "shrink-0 text-primary" : "ml-auto shrink-0 text-primary"}>
          Xで開く
        </span>
      </a>
    );
  const { author, media, metrics, poll, quote, url, replyingTo, communityNote, createdAt } = tweet,
    text =
      bare && media.length
        ? tweet.text.replace(/\s*https:\/\/t\.co\/\w+\s*$/i, "").trim()
        : tweet.text;
  return (
    <div className={card}>
      {!bare && (
        <div className="flex items-start gap-3 px-4 pt-3">
          {author?.avatar ? (
            <Remote
              src={author.avatar}
              lazy={false}
              c="h-10 w-10 shrink-0 rounded-full object-cover"
            />
          ) : (
            <div className="h-10 w-10 shrink-0 rounded-full bg-secondary" />
          )}
          <div className="min-w-0 flex-1 leading-tight">
            <div className="flex min-w-0 items-center gap-1">
              <span className="truncate font-bold text-foreground">{author?.name || "X"}</span>
              {author?.verified && <Check c="h-[16px] w-[16px]" />}
            </div>
            <div className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
              <span className="truncate">@{author?.screenName || ""}</span>
              {replyingTo && <span className="shrink-0 truncate">· 返信先: @{replyingTo}</span>}
            </div>
          </div>
          <a
            href={url}
            {...link}
            aria-label="Xで開く"
            className="mt-1 shrink-0 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <XLogo c="h-4 w-4" />
          </a>
        </div>
      )}
      {text && (
        <p
          className={
            bare
              ? "mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-normal text-foreground"
              : "mt-2 whitespace-pre-wrap break-words px-4 text-[15px] leading-normal text-foreground"
          }
        >
          {linkify(text)}
        </p>
      )}
      {communityNote && (
        <div
          className={
            (bare ? "mt-2" : "mx-4 mt-2") +
            " rounded-lg border border-border bg-secondary/40 p-2.5 text-xs text-muted-foreground"
          }
        >
          <span className="font-bold text-foreground">コミュニティノート: </span>
          {communityNote}
        </div>
      )}
      <MediaGrid media={media} url={url} />
      {poll && (
        <div className="mx-4 mb-1 mt-2 space-y-1.5">
          {keyed(poll.choices, (c) => c.label).map(([key, c]) => (
            <div key={key} className="relative overflow-hidden rounded-md border border-border">
              <div
                className="absolute inset-y-0 left-0 bg-primary/15"
                style={{ width: c.percentage + "%" }}
              />
              <div className="relative flex items-center justify-between px-2.5 py-1.5 text-sm">
                <span className="truncate">{c.label}</span>
                <span className="ml-2 shrink-0 font-bold tabular-nums">
                  {Math.round(c.percentage)}%
                </span>
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            {count(poll.totalVotes)}票
            {poll.endsAt ? " · " + date(new Date(poll.endsAt).toISOString(), true) + "終了" : ""}
          </p>
        </div>
      )}
      {quote && <Quote tweet={quote} />}
      {!bare && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
          {(
            [
              [MessageCircle, "replies", "返信"],
              [Repeat2, "retweets", "リポスト"],
              [Heart, "likes", "いいね"],
              [Bookmark, "bookmarks", "ブックマーク"],
              [Eye, "views", "表示"],
            ] as const
          ).map(([Icon, k, label]) => (
            <span
              key={k}
              className="inline-flex items-center gap-1"
              aria-label={label}
              title={label}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="tabular-nums">{count(metrics[k])}</span>
            </span>
          ))}
          <span className="ml-auto shrink-0">{date(createdAt, true)}</span>
        </div>
      )}
    </div>
  );
}
