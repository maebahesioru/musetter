"use client";

import { formatDistanceToNow } from "date-fns";
import {
  ArrowRightLeft,
  AtSign,
  BarChart3,
  Coins,
  Gift,
  Heart,
  Mail,
  MessageCircle,
  Quote,
  Repeat2,
  Trophy,
  UserPlus,
  type LucideIcon,
  BriefcaseBusiness,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState } from "react";

import type { GET as AiNotificationsRoute } from "@/app/api/ai/notifications/route";
import { Avatar, NOTE, Spinner } from "@/components/base";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { NARROW, PAD, Shell, STICKY } from "@/components/Shell";
import { send, json, type Payload } from "@/lib/apiAuth";
import { useI18n } from "@/lib/context/I18nContext";
import type { NotificationType } from "@/lib/db/tables";
import type { MessageKey } from "@/lib/i18n";
import { DATE_FNS_LOCALES } from "@/lib/i18n/dateFns";
import { dig } from "@/lib/json";
import { useReachEnd } from "@/lib/useReachEnd";
import { parseDbDate } from "@/lib/utils/date";
import { reconcileViewAccount } from "@/lib/viewAccount";

type Notice = Payload<typeof AiNotificationsRoute>["notifications"][number];
const KINDS: Record<NotificationType, [LucideIcon, string, string, string?]> = {
    like: [Heart, "text-pink-500 fill-pink-500", "likedPost"],
    retweet: [Repeat2, "text-green-500", "repostedPost"],
    comment: [MessageCircle, "text-blue-500", "commentedPost"],
    reply: [MessageCircle, "text-blue-500", "repliedComment"],
    follow: [UserPlus, "text-primary", "followedYou"],
    mention: [AtSign, "text-primary", "mentionedYou"],
    tip: [Coins, "text-yellow-500", "tippedYou"],
    gift: [Gift, "text-pink-500", "giftedYou"],
    quote: [Quote, "text-purple-500", "quotedPost"],
    comment_like: [Heart, "text-pink-500 fill-pink-500", "likedComment"],
    comment_retweet: [Repeat2, "text-green-500", "repostedComment"],
    handle_sale: [ArrowRightLeft, "text-amber-500", "boughtHandle", "received"],
    transfer: [Coins, "text-yellow-500", "receivedTransfer", "amount"],
    dm: [Mail, "text-blue-500", "dmReceived"],
    bet_result: [Trophy, "text-amber-500", "betLost", "payout"],
    poll_ended: [BarChart3, "text-primary", "pollEnded", "total_votes"],
    bounty: [BriefcaseBusiness, "text-amber-500", "bountyUpdated"],
  },
  TABS = {
    all: "",
    mentions: "mention comment reply",
    likes: "like",
    reposts: "retweet",
    follows: "follow",
  };

const handleOf = (data: unknown) => {
  const handle = dig(data, "handle");
  return typeof handle === "string" ? handle : "";
};

export default function NotificationsPage() {
  const { t, locale, formatNumber } = useI18n(),
    router = useRouter(),
    [all, setAll] = useState<Notice[]>([]),
    [loading, setLoading] = useState(true),
    [more, setMore] = useState(false),
    [rest, setRest] = useState(true),
    [page, setPage] = useState(1),
    [tab, setTab] = useState<keyof typeof TABS>("all"),
    [me, setMe] = useState(false),
    load = async (n: number) => {
      const first = n === 1;
      (first ? setLoading : setMore)(true);
      try {
        const res = await fetch(`/api/ai/notifications?limit=20&offset=${(n - 1) * 20}`);
        if (res.ok) {
          const list = (await json<Payload<typeof AiNotificationsRoute>>(res)).notifications;
          setAll((prev) => (first ? list : [...prev, ...list]));
          setRest(list.length === 20);
          if (first && list.length) void send("/api/ai/notifications", { all: true });
        } else if (res.status === 401 || res.status === 403) {
          console.error("Authentication error:", res.status);
          if (first)
            setTimeout(() => {
              if (localStorage.accessToken) void load(1);
            }, 1000);
        }
      } catch (error) {
        console.error("Failed to fetch notifications:", error);
      } finally {
        setLoading(false);
        setMore(false);
      }
    };
  const start = useEffectEvent(() => load(1));
  useEffect(() => {
    void (async () => {
      if (!(await reconcileViewAccount())) {
        setLoading(false);
        return router.replace("/login");
      }
      setMe(true);
      void start();
    })();
  }, [router]);
  const end = useReachEnd(() => {
    if (!rest || more || loading || !me) return;
    setPage(page + 1);
    void load(page + 1);
  });
  if (!me && !loading)
    return (
      <Shell main="flex-1 min-w-0 border-x border-border min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-muted-foreground mb-4">{t("notifications.loginPrompt")}</p>
          <Link href="/login" className="text-primary hover:underline">
            {t("common.login")}
          </Link>
        </div>
      </Shell>
    );
  const list = all.filter((n) => tab === "all" || TABS[tab].split(" ").includes(n.type));
  return (
    <Shell nav main={NARROW + PAD}>
      <MobileHeader title={t("notifications.title")} />
      <div className={STICKY.replace("top-0", "top-0 md:top-0")}>
        <div className="hidden md:flex items-center justify-between px-4 py-3">
          <h1 className="text-xl font-bold">{t("notifications.title")}</h1>
        </div>
        <div className="flex border-b border-border overflow-x-auto no-scrollbar">
          {/* oxlint-disable-next-line typescript/no-unsafe-type-assertion */}
          {(Object.keys(TABS) as (typeof tab)[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={
                "flex-1 min-w-fit px-2 py-3 text-center text-sm hover:bg-secondary/50 transition-colors relative whitespace-nowrap sm:px-4 sm:text-base " +
                (tab === k ? "font-bold" : "text-muted-foreground")
              }
            >
              {t(`notifications.${k}`)}
              {tab === k && (
                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-1 bg-primary rounded-full" />
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="divide-y divide-border">
        {loading ? (
          [0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex gap-3 px-4 py-3 border-b border-border animate-pulse">
              <div className="h-8 w-8 rounded-full bg-secondary flex-shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-full bg-secondary" />
                </div>
                <div className="h-4 w-3/4 bg-secondary rounded" />
                <div className="h-3 w-1/4 bg-secondary rounded" />
              </div>
            </div>
          ))
        ) : !list.length ? (
          <div className={NOTE}>{t("notifications.empty")}</div>
        ) : (
          <>
            {list.map((n) => {
              const { type, data } = n,
                [Icon, color, text, field = ""] = KINDS[type] ?? [
                  Heart,
                  "text-primary",
                  "fromUser",
                ],
                count = formatNumber(Number(dig(data, field) ?? 0)),
                body = n.post_content || n.comment_content;
              return (
                <Link
                  key={n.id}
                  href={
                    type === "dm"
                      ? "/messages"
                      : type === "bounty"
                        ? "/bounties"
                        : /^comment|^reply$/.test(type) && n.comment_id
                          ? "/comment/" + n.comment_id
                          : n.post_id
                            ? "/post/" + n.post_id
                            : "/" + n.actor_username
                  }
                  className={
                    "flex gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors " +
                    (n.is_read === 0 ? "bg-primary/5" : "")
                  }
                >
                  <div className="flex-shrink-0 pt-1">
                    <Icon className={"h-5 w-5 " + color} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Avatar
                        src={n.actor_avatar_url}
                        alt={n.actor_display_name}
                        c="h-8 w-8 rounded-full object-cover"
                      />
                    </div>
                    <p className="text-sm">
                      <span className="font-bold">{n.actor_display_name}</span>
                      {t(
                        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
                        `notifications.${dig(data, "status") === "won" && type === "bet_result" ? "betWon" : text}` as MessageKey,
                        { handle: handleOf(data), amount: count, count },
                      )}
                    </p>
                    {body && (
                      <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{body}</p>
                    )}
                    <p className="text-xs text-muted-foreground mt-1">
                      {formatDistanceToNow(parseDbDate(n.created_at), {
                        addSuffix: true,
                        locale: DATE_FNS_LOCALES[locale],
                      })}
                    </p>
                  </div>
                </Link>
              );
            })}
            <div ref={end} className="h-10">
              {more && (
                <div className="flex justify-center py-4">
                  <Spinner />
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Shell>
  );
}
