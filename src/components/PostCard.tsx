import { formatDistanceToNow } from "date-fns";
import { BadgeCheck, MoreHorizontal, Pin, Repeat2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useOutside, stop } from "@/components/base";
import { LinkCard } from "@/components/common/LinkCard";
import { TranslateText } from "@/components/common/TranslateText";
import { XEmbed } from "@/components/common/XEmbed";
import { avatarFrame, badgeColor, nameColor, postGlow } from "@/components/decor";
import { MediaDisplay } from "@/components/Media";
import { PostBar } from "@/components/PostBar";
import { HashtagText, PollDisplay, QuotedPostCard, useVote } from "@/components/text";
import { json } from "@/lib/apiAuth";
import type { Post } from "@/lib/contentTypes";
import { useAuth } from "@/lib/context/AuthContext";
import { useI18n } from "@/lib/context/I18nContext";
import { DATE_FNS_LOCALES } from "@/lib/i18n/dateFns";
import { parseDbDate } from "@/lib/utils/date";
import { getProxiedImageUrl } from "@/lib/utils/imageProxy";
import { observePostView } from "@/lib/viewReporter";
import { extractXStatus, isMirroredXPost, stripXStatusUrl } from "@/lib/xLink";

export const deletePost = async (id: number, message: string, failed: string, done: () => void) => {
  if (!confirm(message)) return;
  try {
    const res = await fetch("/api/ai/posts/" + id, { method: "DELETE" });
    if (res.ok) done();
    else alert((await json<{ error?: string }>(res).catch(() => null))?.error || failed);
  } catch {
    alert(failed);
  }
  return true;
};
export const useXPost = (content: string) => {
  const [state, setState] = useState("loading"),
    ref = extractXStatus(content),
    bare = isMirroredXPost(content);
  return {
    ref,
    bare,
    onState: setState,
    text: ref ? stripXStatusUrl(content, ref) : content,
    body: !bare || state === "fail",
    media: !bare || state !== "ok",
  };
};

const boosted = (until?: string | null) => !!until && new Date(until).getTime() > Date.now();
type Extra = { onDelete?: () => void; up?: boolean; down?: boolean; open?: boolean };
export const card = (post: Post, extra?: Extra, key: string | number = post.id) => (
  <PostCard key={key} post={post} at={parseDbDate(post.created_at)} {...extra} />
);
function PostCard({ post: p, at, onDelete, up, down, open }: Extra & { post: Post; at: Date }) {
  "use no memo";
  useAuth();
  const { id, content, display_name: name, image_url: image, quoted_post: quoted } = p,
    { t, locale } = useI18n(),
    router = useRouter(),
    [menu, setMenu] = useState(false),
    [gone, setGone] = useState(false),
    [expanded, setExpanded] = useState(false),
    [{ likes, retweets }] = useState({
      likes: Math.max(0, p.likes_count || 0),
      retweets: Math.max(0, p.retweets_count || 0),
    }),
    ref = useOutside(menu, setMenu),
    x = useXPost(content),
    [poll, setPoll] = useState(p.poll),
    voting = useVote(id, t("notifications.loginPrompt"), t("post.voteFailed"), (next) => {
      setPoll(next);
      onDelete?.();
    });
  useEffect(() => {
    setPoll(p.poll);
  }, [p.poll]);
  if (gone) return null;
  const userId = localStorage.getItem("userId"),
    lines = x.text.split("\n"),
    long = !expanded && (x.text.length > 280 || lines.length > 6),
    link = !x.ref && !image && !quoted && content.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/)?.[0];
  return (
    <article
      ref={(el) => {
        observePostView(el, id);
      }}
      className={`cursor-pointer px-4 py-3 hover:bg-secondary/50 transition-colors ${open ? "" : "border-b border-border"} ${postGlow(p.post_card) ?? ""}`}
      onClick={(e) => {
        if (!(
          e.target instanceof Element && e.target.closest('[role="dialog"],[data-no-post-nav]')
        ))
          router.push("/post/" + id);
      }}
    >
      {p.reposted_by_display_name ? (
        <div className="flex items-center gap-2 mb-1 ml-6">
          <Repeat2 className="h-3 w-3 text-muted-foreground" />
          <span className="text-xs text-muted-foreground font-bold">
            {t("post.repostedBy", { name: p.reposted_by_display_name })}
          </span>
        </div>
      ) : (
        p.is_pinned === 1 &&
        !p.reposted_by_user_id && (
          <div className="flex items-center gap-3 mb-1 ml-6">
            <Pin className="h-3 w-3 text-muted-foreground fill-muted-foreground" />
            <span className="text-xs text-muted-foreground font-bold">{t("post.pinned")}</span>
          </div>
        )
      )}
      <div className="flex gap-3">
        <div className="relative flex flex-col items-center flex-shrink-0">
          {up && (
            <div className="absolute w-0.5 bg-muted-foreground/30 -top-3 h-3 left-1/2 -translate-x-1/2" />
          )}
          <img
            src={getProxiedImageUrl(p.avatar_url)}
            alt={name}
            className={
              "h-10 w-10 rounded-full object-cover " +
              avatarFrame(p.avatar_frame, "ring-2 ring-offset-1", 1)
            }
            onError={(e) => {
              e.currentTarget.src = "/default-avatar-v3.png";
            }}
          />
          {down && (
            <div className="w-0.5 bg-muted-foreground/30 flex-1 min-h-[calc(100%-40px)] mt-1" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-1 flex-wrap min-w-0">
              <span
                className={
                  "font-bold hover:underline truncate " +
                  (nameColor(p.name_color) ?? "text-foreground")
                }
              >
                {name}
              </span>
              {boosted(p.boosted_until) && (
                <span className="rounded-full bg-yellow-100 px-1.5 py-0.5 text-[10px] font-bold text-yellow-700 dark:bg-yellow-900 dark:text-yellow-200">
                  {t("post.boosted")}
                </span>
              )}
              {p.title && (
                <span className="rounded-full bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700 dark:bg-purple-900 dark:text-purple-200">
                  {p.title}
                </span>
              )}
              {p.is_verified === 1 && (
                <BadgeCheck className={"h-[18px] w-[18px] " + badgeColor(p.badge_color)} />
              )}
              <span className="text-muted-foreground truncate">@{p.username}</span>
              <span className="text-muted-foreground">·</span>
              <span
                className="text-muted-foreground hover:underline whitespace-nowrap"
                suppressHydrationWarning
              >
                {formatDistanceToNow(at, { locale: DATE_FNS_LOCALES[locale], addSuffix: true })}
              </span>
            </div>
            {p.user_id && userId && parseInt(userId) === p.user_id && (
              <div className="relative" ref={ref}>
                <button
                  type="button"
                  onClick={(e) => {
                    stop(e);
                    setMenu(!menu);
                  }}
                  className="rounded-full p-2 text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors -mt-1 -mr-2"
                  aria-label={t("post.more")}
                >
                  <MoreHorizontal className="h-5 w-5" />
                </button>
                {menu && (
                  <div className="absolute right-0 top-full mt-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap min-w-[280px] max-w-[calc(100vw-2rem)] dropdown-menu">
                    <button
                      type="button"
                      onClick={async (e) => {
                        stop(e);
                        if (
                          await deletePost(
                            id,
                            t("post.deleteConfirm"),
                            t("post.deleteFailed"),
                            () => {
                              setGone(true);
                              onDelete?.();
                            },
                          )
                        )
                          setMenu(false);
                      }}
                      className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors font-bold text-[15px] text-destructive"
                    >
                      <Trash2 className="h-5 w-5 flex-shrink-0" />
                      {t("common.delete")}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          {x.body && (
            <>
              {long ? (
                <div className="mt-0.5">
                  <p className="text-[15px] text-foreground whitespace-pre-wrap leading-normal break-words">
                    <HashtagText content={lines.slice(0, 6).join("\n").slice(0, 280)} />
                    <span className="text-muted-foreground">...</span>
                  </p>
                  <button
                    type="button"
                    onClick={(e) => {
                      stop(e);
                      setExpanded(true);
                    }}
                    className="text-primary text-sm hover:underline mt-1"
                  >
                    {t("post.showMore")}
                  </button>
                </div>
              ) : (
                <p className="mt-0.5 text-[15px] text-foreground whitespace-pre-wrap leading-normal break-words">
                  <HashtagText content={x.text} />
                </p>
              )}
              <TranslateText text={x.text} />
            </>
          )}
          {x.ref ? (
            <XEmbed id={x.ref.id} bare={x.bare} onState={x.onState} />
          ) : (
            link && <LinkCard url={link} />
          )}
          {poll && (
            <div className="mt-3">
              <PollDisplay poll={poll} {...voting} />
            </div>
          )}
          {image && x.media && (
            <div className="mt-3">
              <MediaDisplay url={image} alt={p.image_alt} />
            </div>
          )}
          {quoted && (
            <div className="mt-3">
              <QuotedPostCard post={quoted} />
            </div>
          )}
          <PostBar
            id={id}
            name={name}
            comments={p.comments_count ?? 0}
            retweets={retweets}
            likes={likes}
            views={p.views_count}
          />
        </div>
      </div>
    </article>
  );
}
