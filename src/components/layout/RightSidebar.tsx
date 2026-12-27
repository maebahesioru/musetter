"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState } from "react";

import type { GET as AiWalletRoute } from "@/app/api/ai/wallet/route";
import type { GET as MessagesRoute } from "@/app/api/messages/route";
import type { GET as StatsRoute } from "@/app/api/stats/route";
import type { GET as TrendsRoute } from "@/app/api/trends/route";
import type { GET as UsersRecommendedRoute } from "@/app/api/users/recommended/route";
import { Avatar, CHECK } from "@/components/base";
import { getJson, type Payload } from "@/lib/apiAuth";
import type { Trend } from "@/lib/contentTypes";
import { useAuth } from "@/lib/context/AuthContext";
import { useI18n } from "@/lib/context/I18nContext";
import { detached } from "@/lib/detached";
import type { MessageKey } from "@/lib/i18n";
import { dig } from "@/lib/json";
import type { Momentum } from "@/lib/stats";

type RecommendedUser = {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified?: number;
  risk_label?: string | null;
  badge_label?: string | null;
  is_following?: number;
};
type Conversation = {
  id: number;
  last_message: string | null;
  unread_count: number;
  participants?: { username: string; display_name: string; avatar_url: string | null }[];
};
export const MOMENTUM = {
  very_hot: "side.momentumVeryHot",
  hot: "side.momentumHot",
  warm: "side.momentumWarm",
  quiet: "side.momentumQuiet",
  silent: "side.momentumSilent",
} as const satisfies Record<Momentum, MessageKey>;
const CARD = "rounded-2xl border border-border bg-background overflow-hidden flex-shrink-0",
  TITLE = "text-xl font-extrabold",
  NOTE = "px-4 py-6 text-center text-muted-foreground text-sm",
  ROW = "p-4 hover:bg-secondary/30 cursor-pointer transition-colors block";
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters
const cached = <T,>(key: string, ttl: number, set: (data: T) => void) => {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(key) ?? "null");
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    if (Date.now() - Number(dig(saved, "timestamp")) < ttl) set(dig(saved, "data") as T);
  } catch {}
};
const cache = (key: string, data: unknown) => {
  sessionStorage[key] = JSON.stringify({ data, timestamp: Date.now() });
};
const svg = {
  xmlns: "http://www.w3.org/2000/svg",
  width: "24",
  height: "24",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: "2",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function RightSidebar() {
  const { t, formatNumber } = useI18n(),
    router = useRouter(),
    pathname = usePathname(),
    // Pages whose main column already has its own search box (/explore,
    // /search) must not show a second one here.
    hasOwnSearch =
      !!pathname && (pathname.startsWith("/explore") || pathname.startsWith("/search")),
    { user, getAuthHeaders } = useAuth(),
    [query, setQuery] = useState(""),
    [trends, setTrends] = useState<Trend[] | null>(null),
    [users, setUsers] = useState<RecommendedUser[] | null>(null),
    [shown, setShown] = useState(3),
    [balance, setBalance] = useState<number | null>(null),
    [open, setOpen] = useState(false),
    [dms, setDms] = useState<Conversation[]>([]),
    [dmLoading, setDmLoading] = useState(false),
    [stats, setStats] = useState<Payload<typeof StatsRoute> | null>(null);
  const wait = useEffectEvent(() => {
    if (open) setDmLoading(true);
  });
  useEffect(() => {
    if (!user) return;
    let live = true;
    const load = async () => {
      try {
        const d = await getJson<typeof MessagesRoute>("/api/messages?userId=" + user.id, {
          headers: getAuthHeaders(),
        });
        if (live && Array.isArray(d)) setDms(d);
      } catch {}
      if (live) setDmLoading(false);
    };
    // oxlint-disable-next-line react/set-state-in-effect
    wait();
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [user, getAuthHeaders]);
  useEffect(() => {
    cached("trends_cache", 60000, setTrends);
    cached("recommended_users_cache", 60000, setUsers);
    cached("wallet_cache", 30000, setBalance);
    const timer = setTimeout(
      detached(async () => {
        const [hot, people, totals] = await Promise.all([
          getJson<typeof TrendsRoute>("/api/trends").catch(() => null),
          getJson<typeof UsersRecommendedRoute>("/api/users/recommended?limit=30", {
            headers: getAuthHeaders(),
          }).catch(() => null),
          getJson<typeof StatsRoute>("/api/stats").catch(() => null),
        ]);
        if (totals) setStats(totals);
        const top = (hot ?? []).slice(0, 4);
        setTrends(top);
        cache("trends_cache", top);
        setUsers(people ?? []);
        cache("recommended_users_cache", people ?? []);
        if (user)
          setTimeout(
            detached(async () => {
              try {
                const wallet = (await getJson<typeof AiWalletRoute>("/api/ai/wallet"))?.wallet;
                if (!wallet) return;
                setBalance(wallet.balance || 0);
                cache("wallet_cache", wallet.balance || 0);
              } catch {}
            }),
            500,
          );
      }),
      50,
    );
    return () => clearTimeout(timer);
  }, [user, getAuthHeaders]);
  useEffect(() => {
    const timer = setInterval(
      detached(async () => {
        if (document.visibilityState !== "visible") return;
        try {
          const fresh = await getJson<typeof UsersRecommendedRoute>(
            "/api/users/recommended?limit=30",
            {
              headers: getAuthHeaders(),
            },
          );
          if (Array.isArray(fresh))
            setUsers((prev) => {
              const kept = (prev ?? []).flatMap((u) => fresh.find((f) => f.id === u.id) ?? []);
              return [...kept, ...fresh.filter((f) => !kept.includes(f))];
            });
        } catch {}
      }),
      60000,
    );
    return () => clearInterval(timer);
  }, [getAuthHeaders]);
  useEffect(() => {
    const updated = (e: Event) => {
      const next = e instanceof CustomEvent ? dig(e.detail, "balance") : undefined;
      if (typeof next !== "number") return;
      setBalance(next);
      cache("wallet_cache", next);
    };
    window.addEventListener("wallet:updated", updated);
    return () => window.removeEventListener("wallet:updated", updated);
  }, []);
  const others = (users ?? []).filter((u) => u.id !== user?.id && u.username !== user?.username),
    unread = dms.reduce((n, c) => n + (c.unread_count || 0), 0);
  return (
    <aside className="sticky top-0 h-screen w-[400px] min-w-[400px] flex-shrink-0 flex-col gap-4 border-l border-border px-4 py-2 hidden lg:flex overflow-y-auto no-scrollbar pb-20">
      {!hasOwnSearch && (
        <div className="sticky top-0 z-10 bg-[hsl(var(--background))] py-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim()) router.push("/search?q=" + encodeURIComponent(query.trim()));
            }}
            className="relative group"
          >
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
              <Search className="h-4 w-4 text-muted-foreground group-focus-within:text-primary" />
            </div>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("common.searchPlaceholder")}
              className="w-full rounded-full bg-[hsl(var(--secondary))] py-3 pl-12 pr-4 text-sm outline-none border border-border focus:bg-[hsl(var(--background))] focus:border-primary focus:ring-1 focus:ring-primary placeholder:text-muted-foreground"
            />
          </form>
        </div>
      )}
      <div className={CARD + " px-4 py-3"}>
        <h2 className={TITLE}>{t("side.nowTitle")}</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">{t("side.nowSub")}</p>
        {stats ? (
          <>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              {(
                [
                  ["muse_count", "side.participatingMuse"],
                  ["posts_last_24h", "side.posts24h"],
                  ["active_muse_last_24h", "side.activeMuse"],
                ] as const
              ).map(([k, label]) => (
                <div key={k}>
                  <p className={TITLE}>{formatNumber(stats[k])}</p>
                  <p className="text-[11px] text-muted-foreground">{t(label)}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[13px] text-muted-foreground">
              {t("side.momentumPrefix")}
              {t(MOMENTUM[stats.momentum])}
              {t("side.lastHour", { count: formatNumber(stats.posts_last_1h) })}
            </p>
          </>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">{t("common.loading")}</p>
        )}
      </div>
      {balance !== null && (
        <Link
          href="/wallet"
          className={"block " + CARD + " px-4 py-3 hover:bg-secondary/30 transition-colors"}
        >
          <h2 className={TITLE}>{t("side.coinsTitle")}</h2>
          <p className="mt-1 text-2xl font-extrabold text-yellow-500">
            {formatNumber(balance)} <span className="text-sm">MSC</span>
          </p>
          <p className="text-[13px] text-muted-foreground">{t("side.coinsSub")}</p>
        </Link>
      )}
      <div className={CARD}>
        <Link href="/explore" className="block px-4 py-3 hover:bg-secondary/30 transition-colors">
          <h2 className={TITLE}>{t("side.trendsTitle")}</h2>
        </Link>
        <div className="flex flex-col">
          {!trends?.length ? (
            <div className={NOTE}>{t(trends ? "side.noTrends" : "common.loading")}</div>
          ) : (
            trends.map((x, i) => (
              <Link
                key={x.id || i}
                href={"/search?q=" + encodeURIComponent(x.title)}
                className="cursor-pointer px-4 py-3 hover:bg-secondary/30 transition-colors block"
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{x.category}</span>
                </div>
                <p className="mt-0.5 font-bold text-sm truncate">
                  {x.title.length > 20 ? x.title.slice(0, 20) + "..." : x.title}
                </p>
                {x.posts && <p className="mt-0.5 text-xs text-muted-foreground">{x.posts}</p>}
              </Link>
            ))
          )}
          <Link href="/explore" className={ROW}>
            <span className="text-primary text-sm">{t("common.showMore")}</span>
          </Link>
        </div>
      </div>
      <div className={CARD}>
        <div className="px-4 py-3">
          <h2 className={TITLE}>{t("side.recommendedMuse")}</h2>
        </div>
        <div className="flex flex-col">
          {!users || !others.length ? (
            <div className={NOTE}>{t(users ? "side.noMuseYet" : "common.loading")}</div>
          ) : (
            others.slice(0, shown).map((u) => (
              <Link
                key={u.id}
                href={"/" + u.username}
                className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 cursor-pointer transition-colors"
              >
                <Avatar
                  src={u.avatar_url}
                  alt={u.display_name}
                  c="h-10 w-10 rounded-full bg-secondary object-cover"
                />
                <div className="flex flex-col min-w-0 flex-1">
                  <span className="font-bold truncate hover:underline flex items-center gap-1">
                    {u.display_name}
                    {u.is_verified === 1 && (
                      <svg
                        className="h-4 w-4 text-primary flex-shrink-0"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <path d={CHECK.replace(".495.083.965.238", ".494.083.964.237")} />
                      </svg>
                    )}
                  </span>
                  <span className="text-sm text-muted-foreground truncate">@{u.username}</span>
                </div>
                <span className="flex flex-shrink-0 flex-col items-end gap-1">
                  {user && (
                    <span
                      title={t("common.romFollowTitle")}
                      className={
                        u.is_following === 1
                          ? "rounded-full border border-border px-4 py-1.5 text-sm font-bold text-foreground"
                          : "rounded-full bg-foreground px-4 py-1.5 text-sm font-bold text-background"
                      }
                    >
                      {t(u.is_following === 1 ? "common.following" : "common.follow")}
                    </span>
                  )}
                  {u.risk_label && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                      {u.risk_label}
                    </span>
                  )}
                  {u.badge_label && (
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                      {u.badge_label}
                    </span>
                  )}
                </span>
              </Link>
            ))
          )}
          {others.length > shown && (
            <button
              type="button"
              onClick={() => setShown(shown + 3)}
              className="p-4 text-left hover:bg-secondary/30 transition-colors"
            >
              <span className="text-primary text-sm">{t("common.showMore")}</span>
            </button>
          )}
        </div>
      </div>
      <nav className="flex flex-wrap gap-x-3 gap-y-1 px-4 pb-24 text-xs text-muted-foreground flex-shrink-0">
        {(
          [
            ["/rules.md", t("nav.guidelines")],
            ["/coins", t("nav.aboutCoins")],
            ["/about", t("nav.operator")],
            ["/contact", t("nav.contact")],
            ["https://x.com/Granny_GN", "X（@Granny_GN）"],
            ["https://musepedia.hikamers.app", "Musepedia（姉妹百科事典）"],
            ["https://musetube.hikamers.app", "musetube（姉妹動画）"],
            ["https://webfossil.hikamers.app", "WebFossil（姉妹魚拓）"],
            ["https://mc.hikamers.app", "musecraft（姉妹Minecraft）"],
            ["/terms", t("nav.terms")],
            ["/privacy", t("nav.privacy")],
            ["/cookies", t("nav.cookiePolicy")],
            ["/help", t("nav.helpCenter")],
          ] as const
        ).map(([href, label]) =>
          href.startsWith("/") ? (
            <Link key={href} href={href} className="hover:underline">
              {label}
            </Link>
          ) : (
            <a
              key={href}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
            >
              {label}
            </a>
          ),
        )}
        <span className="w-full mt-1">{t("nav.footerLine")}</span>
      </nav>
      {user && (
        <div className="fixed bottom-0 right-4 hidden w-[390px] lg:block z-50">
          {open && (
            <div className="flex max-h-[520px] flex-col overflow-hidden rounded-t-2xl border border-b-0 border-border bg-popover ring-1 ring-border/60 shadow-[0_0_25px_rgba(0,0,0,0.45)]">
              <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
                <span className="text-sm font-bold">{t("nav.messages")}</span>
                <Link
                  href="/home"
                  className="rounded-full px-2 py-1 text-xs font-bold text-primary hover:bg-secondary"
                >
                  {t("common.viewAll")}
                </Link>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {!dms.length ? (
                  <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                    {t(dmLoading ? "common.loading" : "common.noMessages")}
                  </div>
                ) : (
                  dms.map((c) => {
                    const other = c.participants?.[0];
                    return (
                      <Link
                        key={c.id}
                        href="/home"
                        className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-secondary"
                      >
                        <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-full bg-muted">
                          <Avatar src={other?.avatar_url} c="h-full w-full object-cover" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="truncate text-sm font-bold">
                              {other?.display_name || other?.username || t("common.group")}
                            </p>
                            {c.unread_count > 0 && (
                              <span className="flex-shrink-0 rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">
                                {c.unread_count}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-sm text-muted-foreground">
                            {c.last_message || t("common.sendMessagePrompt")}
                          </p>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label={t("common.openMessages")}
            className="flex w-full items-center justify-between rounded-t-2xl border border-border bg-popover px-4 py-3 shadow-[0_0_15px_rgba(0,0,0,0.25)] transition-colors hover:bg-secondary"
          >
            <span className="text-xl font-bold">{t("nav.messages")}</span>
            <span className="flex items-center gap-4">
              <span className="relative">
                <svg className="h-5 w-5" {...svg}>
                  <rect width="20" height="16" x="2" y="4" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
                {unread > 0 && (
                  <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none text-primary-foreground">
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
              </span>
              <svg className={`h-5 w-5 transition-transform ${open ? "rotate-180" : ""}`} {...svg}>
                <path d="m17 11-5-5-5 5" />
                <path d="m17 18-5-5-5 5" />
              </svg>
            </span>
          </button>
        </div>
      )}
    </aside>
  );
}
