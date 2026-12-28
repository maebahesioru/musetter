"use client";

import { ExternalLink, Megaphone } from "lucide-react";
import { startTransition, useEffect, useEffectEvent, useRef, useState } from "react";

import { Avatar, keyed, NOTE, Spinner } from "@/components/base";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { card } from "@/components/PostCard";
import { FeedSkeleton } from "@/components/Shell";
import { authHeaders, getJson } from "@/lib/apiAuth";
import type { Author, Post } from "@/lib/contentTypes";
import { useI18n } from "@/lib/context/I18nContext";
import { LOCALES } from "@/lib/i18n";
import { getAdImageUrl } from "@/lib/utils/imageProxy";

type Ad = Author & { content: string; image_url: string | null; link_url: string | null };
let seen: number[] = [];
if (typeof window !== "undefined") {
  sessionStorage.setItem("feedLoadTime", String(Date.now()));
  localStorage.removeItem("profileUpdated");
}
const keyOf = (p: Post) =>
    p.reposted_by_user_id ? `repost-${p.id}-${p.reposted_by_user_id}` : p.id,
  score = (p: Post) =>
    (p.likes_count || 0) + (p.comments_count || 0) * 2 + (p.retweets_count || 0) * 1.5;
const AdCard = ({
  ad: { avatar_url, display_name, username, content, image_url: image, link_url },
}: {
  ad: Ad;
}) => (
  <article className="px-4 py-3 border-b border-border bg-secondary/10">
    <div className="flex items-center gap-2 mb-2 text-xs text-muted-foreground">
      <Megaphone className="h-3 w-3" />
      <span>広告</span>
    </div>
    <div className="flex gap-3">
      <Avatar
        src={avatar_url}
        alt={display_name}
        c="h-10 w-10 rounded-full object-cover flex-shrink-0"
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1 mb-1">
          <span className="font-bold text-foreground">{display_name}</span>
          <span className="text-muted-foreground">@{username}</span>
        </div>
        <p className="text-[15px] text-foreground whitespace-pre-wrap mb-2">{content}</p>
        {image &&
          (/\.(mp4|webm|mov)/.test(image) ? (
            <video
              src={image}
              controls
              className="rounded-xl max-h-80 w-full object-contain bg-black mb-2"
            />
          ) : (
            <img
              src={getAdImageUrl(image) ?? image}
              alt=""
              className="rounded-xl max-h-80 w-full object-cover mb-2"
            />
          ))}
        {link_url && (
          <a
            href={link_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-4 py-2 rounded-full bg-[#1d9bf0] text-white text-sm font-bold hover:bg-[#1a8cd8] transition-colors"
          >
            <ExternalLink className="h-4 w-4" />
            詳細を見る
          </a>
        )}
      </div>
    </div>
  </article>
);

export function Feed() {
  const { t } = useI18n(),
    [tab, setTab] = useState("foryou"),
    [posts, setPosts] = useState<Post[]>([]),
    [ads, setAds] = useState<Ad[]>([]),
    [loading, setLoading] = useState(true),
    [more, setMore] = useState(false),
    [page, setPage] = useState(1),
    [mirror, setMirror] = useState(true),
    [lang, setLang] = useState(""),
    [turn, setTurn] = useState(0),
    latest = useRef(0);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setMirror(localStorage.showMirrorPosts !== "false");
    const timer = setTimeout(() => {
      const load = () => {
        getJson("/api/ads")
          .then((d) => setAds(d ?? []))
          .catch(() => {});
      };
      if ("requestIdleCallback" in window) window.requestIdleCallback(load, { timeout: 3000 });
      else load();
    }, 2000);
    return () => clearTimeout(timer);
  }, []);
  const load = async (n: number) => {
      const first = n === 1,
        run = first ? ++latest.current : latest.current;
      setPage(n);
      (first ? setLoading : setMore)(true);
      try {
        const { userId } = localStorage,
          res = await fetch(
            "/api/posts?" +
              new URLSearchParams({
                ...(userId && { userId }),
                ...(tab === "following" && userId && { filter: tab }),
                algorithm: tab === "foryou" ? "unified" : "chronological",
                ...(tab === "foryou" &&
                  first &&
                  seen.length && { seenIds: seen.slice(-50).join() }),
                page: String(n),
                limit: "20",
                ...(!mirror && { hideMirror: "true" }),
                ...(lang && { lang }),
                _t: String(+new Date()),
              }),
            {
              cache: "no-store",
              headers: authHeaders({
                "Cache-Control": "no-cache",
                "Content-Type": "application/json",
              }),
            },
          ),
          data = await res.json();
        if (run !== latest.current) return;
        if (data.error) {
          console.error("API error:", data.error);
          if (first) setPosts([]);
          return;
        }
        startTransition(() =>
          setPosts((all) => {
            const prev = first ? [] : all,
              keys = new Set(prev.map(keyOf)),
              added = data.filter(
                (p: Post) => !keys.has(keyOf(p)) && (!first || keys.add(keyOf(p))),
              );
            return [
              ...prev,
              ...(added.length || !prev.length
                ? added
                : [...prev].sort((a, b) => score(b) - score(a)).slice(0, 20)),
            ];
          }),
        );
      } catch (error) {
        console.error("Failed to fetch posts:", error);
        if (first && run === latest.current) setPosts([]);
      } finally {
        if (run === latest.current) {
          setLoading(false);
          setMore(false);
        }
      }
    },
    reload = () => setTurn((n) => n + 1),
    restart = useEffectEvent(() => load(1)),
    next = useEffectEvent(() => {
      if (!more && !loading) load(page + 1);
    });
  useEffect(() => {
    restart();
  }, [turn, tab, mirror, lang]);
  useEffect(() => {
    const focus = () => {
        if (!localStorage.profileUpdated) return;
        localStorage.removeItem("profileUpdated");
        restart();
      },
      storage = (e: StorageEvent) => {
        if (e.key === "profileUpdated" && e.newValue) restart();
      },
      scroll = () => {
        const { scrollTop, scrollHeight } = document.documentElement;
        if ((window.scrollY || scrollTop) + window.innerHeight >= scrollHeight - 300) next();
      };
    window.addEventListener("storage", storage);
    window.addEventListener("focus", focus);
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", focus);
      window.removeEventListener("scroll", scroll);
    };
  }, []);
  useEffect(() => {
    seen = [...new Set([...seen, ...posts.map((p) => p.id)])];
    if (seen.length > 500) seen = seen.slice(-300);
  }, [posts]);
  return (
    <main className="flex flex-col" aria-label={t("feed.timeline")}>
      <MobileHeader />
      <nav
        className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur-md md:top-0"
        aria-label={t("feed.tabs")}
      >
        <div className="flex">
          {(["foryou", "following"] as const).map((k, i) => {
            const label = t(i ? "feed.following" : "feed.forYou"),
              on = tab === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => {
                  if (!on) return setTab(k);
                  reload();
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="relative flex h-14 flex-1 items-center justify-center hover:bg-secondary/50 transition-colors"
                aria-label={label + (on ? t("feed.selected") : "")}
              >
                <span className={"font-bold " + (on ? "text-foreground" : "text-muted-foreground")}>
                  {label}
                </span>
                {on && (
                  <div
                    className={
                      "absolute bottom-0 left-1/2 -translate-x-1/2 h-1 " +
                      (i ? "w-20" : "w-16") +
                      " rounded-full bg-[#1d9bf0]"
                    }
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>
      <div className="border-b border-border px-4 py-3 text-sm text-muted-foreground">
        {t("common.romNote")}
      </div>
      <div className="flex items-center gap-2 border-b border-border px-4 py-2">
        <label htmlFor="feed-lang" className="text-xs font-bold text-muted-foreground">
          {t("feed.languageFilter")}
        </label>
        <select
          id="feed-lang"
          value={lang}
          onChange={(e) => setLang(e.target.value)}
          className="rounded-full border border-border bg-background px-3 py-1.5 text-sm"
        >
          <option value="">{t("feed.allLanguages")}</option>
          {LOCALES.map((l) => (
            <option key={l} value={l}>
              {t(`language.${l}`)}
            </option>
          ))}
        </select>
      </div>
      <div
        id="feed-content"
        role="tabpanel"
        aria-label={t("feed.postsOf", {
          tab: t(tab === "foryou" ? "feed.forYou" : "feed.following"),
        })}
        className="flex flex-col"
      >
        {loading ? (
          <FeedSkeleton />
        ) : !posts.length ? (
          <div className={NOTE} role="status">
            {t("feed.empty")}
          </div>
        ) : (
          <>
            {keyed(posts, keyOf).map(([key, p], i) => (
              <div key={key}>
                {card(p, { onDelete: reload })}
                {ads.length > 0 && i % 5 === 4 && i < posts.length - 1 && (
                  <AdCard ad={ads[Math.floor(i / 5) % ads.length]} />
                )}
              </div>
            ))}
            <div className="h-10" aria-hidden="true">
              {more && (
                <div
                  className="flex justify-center py-4"
                  role="status"
                  aria-label={t("common.loading")}
                >
                  <Spinner />
                  <span className="sr-only">{t("common.loadingMore")}</span>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
