import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Avatar, keyed, stop } from "@/components/base";
import { jsonHeaders, send, json } from "@/lib/apiAuth";
import type { Poll } from "@/lib/models/poll";
import type { QuotedPost } from "@/lib/models/post";
import { parseDbDate } from "@/lib/utils/date";
import { ago, formatTimeRemaining } from "@/lib/utils/format";

export function HashtagText({ content }: { content: string }) {
  const router = useRouter();
  return (
    <span>
      {keyed(content.split(/(https?:\/\/[^\s<>"{}|\\^`[\]]+)/), String).map(([key, s], i) =>
        i % 2 ? (
          <a
            key={key}
            href={s}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#1d9bf0] hover:underline"
            onClick={stop}
          >
            {s}
          </a>
        ) : (
          keyed(s.split(/(#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]+|@\w+)/), String).map(
            ([at, word], j) =>
              j % 2 ? (
                <span
                  key={at}
                  className="text-[#1d9bf0] hover:underline cursor-pointer"
                  onClick={(e) => {
                    stop(e);
                    router.push(
                      (word[0] === "#" ? "/hashtag/" : "/") + encodeURIComponent(word.slice(1)),
                    );
                  }}
                >
                  {word}
                </span>
              ) : (
                <span key={at}>{word}</span>
              ),
          )
        ),
      )}
    </span>
  );
}
export function QuotedPostCard({
  post: { id, avatar_url, display_name, username, created_at, content },
  time = true,
}: {
  post: QuotedPost;
  time?: boolean;
}) {
  const router = useRouter();
  return (
    <div
      className="rounded-2xl border border-border p-3 hover:bg-secondary/30 transition-colors cursor-pointer"
      onClick={(e) => {
        stop(e);
        router.push("/post/" + id);
      }}
    >
      <div className="flex items-center gap-2">
        <Avatar src={avatar_url} alt={display_name} c="h-5 w-5 rounded-full object-cover" />
        <span className="font-bold text-sm text-foreground">{display_name}</span>
        <span className="text-sm text-muted-foreground">@{username}</span>
        {time && (
          <>
            <span className="text-sm text-muted-foreground">·</span>
            <span className="text-sm text-muted-foreground" suppressHydrationWarning>
              {ago(created_at)}
            </span>
          </>
        )}
      </div>
      <p className="mt-1 text-sm text-foreground whitespace-pre-wrap line-clamp-3">{content}</p>
    </div>
  );
}
export const useVote = (
  id: number,
  login: string,
  failed: string,
  onPoll: (poll: Poll) => void,
  log?: boolean,
) => {
  const [busy, setBusy] = useState(false);
  return {
    busy,
    vote: async (optionId: number) => {
      const { userId } = localStorage;
      if (!userId) return alert(login);
      setBusy(true);
      try {
        const res = await send(
            `/api/posts/${id}/poll`,
            { userId: parseInt(userId), optionId },
            "POST",
            jsonHeaders(),
          ),
          data = await json<{ poll: Poll; error?: string }>(res);
        if (res.ok) onPoll(data.poll);
        else alert(data.error || failed);
      } catch (e) {
        if (log) console.error("Vote error:", e);
        alert(failed);
      } finally {
        setBusy(false);
      }
    },
  };
};
const useExpired = (at: string) => {
  const end = parseDbDate(at).getTime(),
    [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!(end >= now)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(end - Date.now() + 1, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [end, now]);
  return end < now;
};
export function PollDisplay({
  poll: { options, total_votes: total, ends_at, has_voted, user_vote_option_id: mine },
  busy,
  vote,
}: {
  poll: Poll;
  busy: boolean;
  vote: (optionId: number) => void;
}) {
  const expired = useExpired(ends_at),
    results = has_voted || expired;
  return (
    <div className="rounded-xl border border-border p-3" onClick={stop}>
      <div className="space-y-2">
        {options.map((o) => {
          const rate = (total > 0 ? Math.round((o.votes_count / total) * 100) : 0) + "%",
            own = mine === o.id;
          return results ? (
            <div key={o.id} className="relative">
              <div
                className={
                  "absolute inset-0 rounded-lg poll-result-bar " +
                  (own ? "bg-primary/20" : "bg-secondary")
                }
                // oxlint-disable-next-line typescript/no-unsafe-type-assertion
                style={{ "--poll-width": rate } as React.CSSProperties}
              />
              <div className="relative flex items-center justify-between px-3 py-2">
                <span className={"min-w-0 break-all text-sm " + (own ? "font-bold" : "")}>
                  {o.option_text}
                  {own && " ✓"}
                </span>
                <span className="text-sm font-medium">{rate}</span>
              </div>
            </div>
          ) : (
            <button
              key={o.id}
              type="button"
              onClick={() => vote(o.id)}
              disabled={busy}
              className="w-full whitespace-normal break-all rounded-lg border border-sky-600 px-3 py-2.5 text-sm text-sky-700 hover:bg-sky-600/10 transition-colors disabled:opacity-50 dark:border-sky-400 dark:text-sky-300"
            >
              {o.option_text}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
        <span>{total}票</span>
        <span>·</span>
        <span>{expired ? "終了" : formatTimeRemaining(ends_at)}</span>
      </div>
    </div>
  );
}
