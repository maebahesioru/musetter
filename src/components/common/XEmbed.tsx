"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, Bookmark, Eye, Heart, MessageCircle, Play, Repeat2 } from "lucide-react";

// FxTwitter(api.fxtwitter.com) から取得した投稿を表示する埋め込みカード。
// ・カード幅は投稿カードのアイコン分まで食い破って最大幅を使う
// ・メディアは複数カラムのグリッドで並べる（1枚だけのときは全幅）

interface XMedia {
  type: "photo" | "video" | "gif";
  url: string;
  thumbnail: string | null;
  width: number | null;
  height: number | null;
  duration: number | null;
  alt: string | null;
}

interface XAuthor {
  name: string;
  screenName: string;
  avatar: string | null;
  verified: boolean;
  verifiedType: string | null;
}

interface XPoll {
  choices: { label: string; count: number; percentage: number }[];
  totalVotes: number;
  endsAt: string | null;
}

interface XTweet {
  id: string;
  url: string;
  text: string;
  lang: string | null;
  createdAt: string | null;
  author: XAuthor | null;
  metrics: { replies: number; retweets: number; likes: number; quotes: number; bookmarks: number; views: number };
  media: XMedia[];
  poll: XPoll | null;
  quote: XTweet | null;
  replyingTo: string | null;
  communityNote: string | null;
}

const clientCache = new Map<string, XTweet>();
const failedCache = new Set<string>();

function stop(e: React.MouseEvent) {
  e.stopPropagation();
}

function photoUrl(url: string, size: "small" | "medium" | "large"): string {
  try {
    const u = new URL(url);
    u.searchParams.set("name", size);
    return u.toString();
  } catch {
    return url;
  }
}

function fmtCount(n: number): string {
  if (!n) return "0";
  try {
    return new Intl.NumberFormat("ja-JP", { notation: "compact", maximumFractionDigits: 1 }).format(n);
  } catch {
    return String(n);
  }
}

function fmtDate(iso: string | null, long = false): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (long) {
    return d.toLocaleString("ja-JP", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString("ja-JP", sameYear ? { month: "short", day: "numeric" } : { year: "numeric", month: "short", day: "numeric" });
}

const SPLIT_RE = /(https?:\/\/[^\s]+|@[A-Za-z0-9_]{1,20}|#[\p{L}\p{N}_]+)/gu;

function linkify(text: string) {
  const parts = text.split(SPLIT_RE);
  return parts.map((part, i) => {
    if (!part) return null;
    if (/^https?:\/\//.test(part)) {
      return (
        <a
          key={i}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          onClick={stop}
          className="text-primary hover:underline break-all"
        >
          {part.replace(/^https?:\/\/(?:www\.)?/, "")}
        </a>
      );
    }
    if (/^@[A-Za-z0-9_]{1,20}$/.test(part)) {
      return (
        <a
          key={i}
          href={"https://x.com/" + part.slice(1)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={stop}
          className="text-primary hover:underline"
        >
          {part}
        </a>
      );
    }
    if (/^#[\p{L}\p{N}_]+$/u.test(part)) {
      // ハッシュタグは X ではなく Musetter 内のハッシュタグページへ送る
      return (
        <a
          key={i}
          href={"/hashtag/" + encodeURIComponent(part.slice(1))}
          onClick={stop}
          className="text-primary hover:underline"
        >
          {part}
        </a>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function XLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function MediaCell({ m, className, overlay }: { m: XMedia; className?: string; overlay?: string }) {
  const poster = m.type === "photo" ? photoUrl(m.url, "large") : m.thumbnail ? photoUrl(m.thumbnail, "small") : null;
  return (
    <div className={"relative overflow-hidden bg-secondary " + (className || "")}>
      {poster ? (
        <img
          src={poster}
          alt={m.alt || ""}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
      ) : null}
      {m.type !== "photo" && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white">
            <Play className="h-5 w-5 fill-current" />
          </span>
        </div>
      )}
      {m.duration ? (
        <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[11px] text-white">
          {Math.floor(m.duration / 60)}:{String(Math.floor(m.duration % 60)).padStart(2, "0")}
        </span>
      ) : null}
      {overlay ? (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-xl font-bold text-white">
          {overlay}
        </div>
      ) : null}
    </div>
  );
}

function MediaGrid({ media, tweetUrl }: { media: XMedia[]; tweetUrl: string }) {
  if (media.length === 0) return null;

  if (media.length === 1) {
    const m = media[0];
    if (m.type === "photo") {
      return (
        <a href={tweetUrl} target="_blank" rel="noopener noreferrer" onClick={stop} className="mt-2 block border-y border-border/70">
          <img
            src={photoUrl(m.url, "large")}
            alt={m.alt || ""}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="max-h-[480px] w-full object-cover"
          />
        </a>
      );
    }
    return (
      <div className="mt-2 border-y border-border/70 bg-black">
        <video
          src={m.url}
          poster={m.thumbnail ? photoUrl(m.thumbnail, "large") : undefined}
          controls
          playsInline
          preload="none"
          onClick={stop}
          className="max-h-[480px] w-full"
        />
      </div>
    );
  }

  const shown = media.slice(0, 4);
  const extra = media.length - shown.length;
  const cols =
    media.length === 2
      ? "grid-cols-2"
      : media.length === 3
        ? "grid-cols-2 sm:grid-cols-3"
        : "grid-cols-2";

  return (
    <a
      href={tweetUrl}
      target="_blank"
      rel="noopener noreferrer"
      onClick={stop}
      className={"mt-2 grid gap-[2px] bg-border/70 " + cols}
    >
      {shown.map((m, i) => (
        <MediaCell
          key={i}
          m={m}
          className="aspect-square"
          overlay={i === shown.length - 1 && extra > 0 ? "+" + extra : undefined}
        />
      ))}
    </a>
  );
}

function QuoteCard({ tweet }: { tweet: XTweet }) {
  const first = tweet.media[0];
  const thumb =
    first && first.type === "photo"
      ? photoUrl(first.url, "small")
      : first && first.thumbnail
        ? photoUrl(first.thumbnail, "small")
        : null;

  return (
    <a
      href={tweet.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={stop}
      className="mx-4 mb-1 mt-2 block rounded-xl border border-border p-3 transition-colors hover:bg-secondary/40"
    >
      <div className="flex items-center gap-1.5 text-sm">
        {tweet.author?.avatar ? (
          <img
            src={tweet.author.avatar}
            alt=""
            referrerPolicy="no-referrer"
            className="h-5 w-5 rounded-full object-cover"
          />
        ) : null}
        <span className="truncate font-bold text-foreground">{tweet.author?.name || ""}</span>
        {tweet.author?.verified && (
          <BadgeCheck className="h-[14px] w-[14px] shrink-0 fill-[#1d9bf0] text-[#1d9bf0]" />
        )}
        <span className="truncate text-muted-foreground">@{tweet.author?.screenName || ""}</span>
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">{fmtDate(tweet.createdAt)}</span>
      </div>
      <div className="mt-1 flex gap-3">
        {/* 引用カード全体が<a>なので、中でlinkifyすると<a>が入れ子になりhydration警告になる */}
        <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm leading-snug text-foreground line-clamp-4">
          {tweet.text}
        </p>
        {thumb && (
          <img
            src={thumb}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-20 w-20 shrink-0 rounded-lg object-cover"
          />
        )}
      </div>
    </a>
  );
}

function PollBlock({ poll }: { poll: XPoll }) {
  return (
    <div className="mx-4 mb-1 mt-2 space-y-1.5">
      {poll.choices.map((c, i) => (
        <div key={i} className="relative overflow-hidden rounded-md border border-border">
          <div className="absolute inset-y-0 left-0 bg-primary/15" style={{ width: c.percentage + "%" }} />
          <div className="relative flex items-center justify-between px-2.5 py-1.5 text-sm">
            <span className="truncate">{c.label}</span>
            <span className="ml-2 shrink-0 font-bold tabular-nums">{Math.round(c.percentage)}%</span>
          </div>
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        {fmtCount(poll.totalVotes)}票{poll.endsAt ? " · " + fmtDate(new Date(poll.endsAt).toISOString(), true) + "終了" : ""}
      </p>
    </div>
  );
}

function Metric({ icon, value, label }: { icon: React.ReactNode; value: number; label: string }) {
  return (
    <span className="inline-flex items-center gap-1" aria-label={label} title={label}>
      {icon}
      <span className="tabular-nums">{fmtCount(value)}</span>
    </span>
  );
}

export function XEmbed({
  id,
  breakout = true,
  bare = false,
  onState,
}: {
  id: string;
  breakout?: boolean;
  /**
   * true なら「投稿本文の代わり」として描画する。
   * ヘッダー(アバター/名前/ハンドル)とメトリクス行を出さず、本文とメディアだけを出す。
   * Xのミラー取り込み投稿（＝本文がツイート本文そのもの）で、投稿ヘッダーとの二重表示を避けるため。
   */
  bare?: boolean;
  /** 取得結果を親へ通知する（ミラー投稿で本文と二重表示しないための判定に使う） */
  onState?: (state: "ok" | "fail") => void;
}) {
  const [tweet, setTweet] = useState<XTweet | null>(clientCache.get(id) || null);
  const [failed, setFailed] = useState(failedCache.has(id));
  const [loading, setLoading] = useState(!clientCache.has(id) && !failedCache.has(id));

  useEffect(() => {
    if (clientCache.has(id) || failedCache.has(id)) {
      setTweet(clientCache.get(id) || null);
      setFailed(failedCache.has(id));
      setLoading(false);
      return;
    }

    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/xembed/" + id);
        if (!res.ok) {
          failedCache.add(id);
          if (alive) setFailed(true);
          return;
        }
        const data = (await res.json()) as XTweet & { notFound?: boolean };
        // 削除・非公開のポストは 200 + notFound で返ってくる（コンソールを汚さないため）
        if (!data || data.notFound || !data.id) {
          failedCache.add(id);
          if (alive) setFailed(true);
          return;
        }
        clientCache.set(id, data);
        if (alive) setTweet(data);
      } catch {
        failedCache.add(id);
        if (alive) setFailed(true);
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [id]);

  // 取得完了を親へ通知（loading 中は何もしない）
  useEffect(() => {
    if (loading) return;
    onState?.(failed || !tweet ? "fail" : "ok");
  }, [loading, failed, tweet, onState]);

  const cardClass = bare
    ? "mt-0.5"
    : breakout
      ? "-ml-[52px] -mr-4 mt-3 overflow-hidden border-y border-border bg-background transition-colors sm:rounded-xl sm:border sm:shadow-sm"
      : "mt-3 overflow-hidden rounded-xl border border-border bg-background transition-colors shadow-sm";

  if (loading) {
    if (bare) {
      return (
        <div className="mt-1 animate-pulse space-y-2">
          <div className="h-3.5 w-full rounded bg-secondary" />
          <div className="h-3.5 w-2/3 rounded bg-secondary" />
        </div>
      );
    }
    return (
      <div className={cardClass + " animate-pulse"}>
        <div className="flex items-center gap-3 px-4 py-3">
          <div className="h-10 w-10 shrink-0 rounded-full bg-secondary" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 w-32 rounded bg-secondary" />
            <div className="h-3 w-20 rounded bg-secondary" />
          </div>
        </div>
        <div className="space-y-2 px-4 pb-4">
          <div className="h-3.5 w-full rounded bg-secondary" />
          <div className="h-3.5 w-2/3 rounded bg-secondary" />
        </div>
      </div>
    );
  }

  if (failed || !tweet) {
    if (bare) {
      return (
        <a
          href={"https://x.com/i/status/" + id}
          target="_blank"
          rel="noopener noreferrer"
          onClick={stop}
          className="mt-2 flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <XLogo className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">x.com/i/status/{id}</span>
          <span className="shrink-0 text-primary">Xで開く</span>
        </a>
      );
    }
    return (
      <a
        href={"https://x.com/i/status/" + id}
        target="_blank"
        rel="noopener noreferrer"
        onClick={stop}
        className={
          (breakout
            ? "-ml-[52px] -mr-4 mt-2 flex items-center gap-2 border-y border-border px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-secondary/40 sm:rounded-xl sm:border"
            : "mt-2 flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-secondary/40") +
          " justify-between"
        }
      >
        <XLogo className="h-4 w-4 shrink-0" />
        <span className="truncate">x.com/i/status/{id}</span>
        <span className="ml-auto shrink-0 text-primary">Xで開く</span>
      </a>
    );
  }

  const author = tweet.author;
  // bare（ミラー投稿の本文代わり）では、末尾の t.co は添付メディア自身を指すことが多いので落とす
  const textBody =
    bare && tweet.media.length > 0
      ? tweet.text.replace(/\s*https:\/\/t\.co\/\w+\s*$/i, "").trim()
      : tweet.text;

  return (
    <div className={cardClass}>
      {!bare && (
      <div className="flex items-start gap-3 px-4 pt-3">
        {author?.avatar ? (
          <img
            src={author.avatar}
            alt=""
            referrerPolicy="no-referrer"
            className="h-10 w-10 shrink-0 rounded-full object-cover"
          />
        ) : (
          <div className="h-10 w-10 shrink-0 rounded-full bg-secondary" />
        )}
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex min-w-0 items-center gap-1">
            <span className="truncate font-bold text-foreground">{author?.name || "X"}</span>
            {author?.verified && (
              <BadgeCheck className="h-[16px] w-[16px] shrink-0 fill-[#1d9bf0] text-[#1d9bf0]" />
            )}
          </div>
          <div className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
            <span className="truncate">@{author?.screenName || ""}</span>
            {tweet.replyingTo && (
              <span className="shrink-0 truncate">· 返信先: @{tweet.replyingTo}</span>
            )}
          </div>
        </div>
        <a
          href={tweet.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={stop}
          aria-label="Xで開く"
          className="mt-1 shrink-0 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <XLogo className="h-4 w-4" />
        </a>
      </div>
      )}

      {textBody ? (
        <p
          className={
            bare
              ? "mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-normal text-foreground"
              : "mt-2 whitespace-pre-wrap break-words px-4 text-[15px] leading-normal text-foreground"
          }
        >
          {linkify(textBody)}
        </p>
      ) : null}

      {tweet.communityNote ? (
        <div className={(bare ? "mt-2" : "mx-4 mt-2") + " rounded-lg border border-border bg-secondary/40 p-2.5 text-xs text-muted-foreground"}>
          <span className="font-bold text-foreground">コミュニティノート: </span>
          {tweet.communityNote}
        </div>
      ) : null}

      <MediaGrid media={tweet.media} tweetUrl={tweet.url} />
      {tweet.poll && <PollBlock poll={tweet.poll} />}
      {tweet.quote && <QuoteCard tweet={tweet.quote} />}

      {!bare && (
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
        <Metric icon={<MessageCircle className="h-3.5 w-3.5" />} value={tweet.metrics.replies} label="返信" />
        <Metric icon={<Repeat2 className="h-3.5 w-3.5" />} value={tweet.metrics.retweets} label="リポスト" />
        <Metric icon={<Heart className="h-3.5 w-3.5" />} value={tweet.metrics.likes} label="いいね" />
        <Metric icon={<Bookmark className="h-3.5 w-3.5" />} value={tweet.metrics.bookmarks} label="ブックマーク" />
        <Metric icon={<Eye className="h-3.5 w-3.5" />} value={tweet.metrics.views} label="表示" />
        <span className="ml-auto shrink-0">{fmtDate(tweet.createdAt, true)}</span>
      </div>
      )}
    </div>
  );
}
