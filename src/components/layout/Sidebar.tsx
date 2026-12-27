"use client";

import {
  Bell,
  Bookmark,
  Check,
  Coins,
  Home,
  List,
  Mail,
  MoreHorizontal,
  Search,
  Settings,
  User,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Avatar, CHECK, useOutside } from "@/components/base";
import { JoinModal } from "@/components/common/JoinModal";
import { ViewLoginModal } from "@/components/common/ViewLoginModal";
import { bearer, getJson } from "@/lib/apiAuth";
import { useI18n } from "@/lib/context/I18nContext";
import {
  clearSavedAccounts,
  fetchKeptViewAccounts,
  handleLogout,
  reconcileViewAccount,
  type KeptViewAccount,
} from "@/lib/viewAccount";

import { AddLogin, EmergencyRevoke, Kept, TokenActivity } from "./account";

const unread = (list: { unread_count?: number }[]) =>
    list.reduce((n, c) => n + (Number(c.unread_count) || 0), 0),
  get = (path: string, id: string) => getJson(`/api/${path}?userId=${id}`, { headers: bearer() });

export function Sidebar() {
  const { t } = useI18n(),
    [user, setUser] = useState<{
      displayName: string;
      username: string;
      avatar?: string | null;
    } | null>(null),
    [notices, setNotices] = useState(0),
    [messages, setMessages] = useState(0),
    [menu, setMenu] = useState(false),
    [join, setJoin] = useState(false),
    [login, setLogin] = useState(false),
    [kept, setKept] = useState<KeptViewAccount[]>([]),
    ref = useOutside(menu, setMenu);
  useEffect(() => {
    if (menu) fetchKeptViewAccounts().then(setKept);
  }, [menu]);
  useEffect(() => {
    const { userId, username, displayName } = localStorage;
    if (userId && username)
      // oxlint-disable-next-line react/set-state-in-effect
      setUser({
        displayName: displayName || username,
        username,
        avatar: sessionStorage.user_avatar,
      });
    clearSavedAccounts();
    try {
      const { count, timestamp } = JSON.parse(sessionStorage.notif_count);
      if (Date.now() - timestamp < 30000) setNotices(count);
    } catch {}
    reconcileViewAccount().then((a) => {
      if (a === null && !localStorage.accessToken) {
        setUser(null);
        setNotices(0);
        setMessages(0);
      } else if (a)
        setUser((p) => ({ ...a, avatar: p?.username === a.username ? p.avatar : null }));
    });
    getJson("/api/ai/me")
      .then((d) => {
        if (!d?.user) return;
        const { id, username: name, display_name: shown, avatar_url: avatar } = d.user;
        setUser({ displayName: shown, username: name, avatar });
        setNotices(d.unread_notifications || 0);
        Object.assign(localStorage, { userId: id, username: name, displayName: shown });
        if (avatar) sessionStorage.user_avatar = avatar;
      })
      .catch(() => {});
    getJson("/api/ai/dm")
      .then((d) => {
        if (Array.isArray(d?.conversations)) setMessages(unread(d.conversations));
      })
      .catch(() => {});
    if (!userId) return;
    const timer = setTimeout(async () => {
      const [profile, notice, list] = await Promise.all(
        [
          getJson("/api/users/" + userId),
          get("notifications/unread", userId),
          get("messages", userId),
        ].map((p) => p.catch(() => null)),
      );
      if (profile?.avatar_url) {
        setUser((p) => p && { ...p, avatar: profile.avatar_url });
        sessionStorage.user_avatar = profile.avatar_url;
      }
      if (notice?.count !== undefined) {
        setNotices(notice.count);
        sessionStorage.notif_count = JSON.stringify({
          count: notice.count,
          timestamp: Date.now(),
        });
      }
      if (Array.isArray(list)) setMessages(unread(list));
    }, 300);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    const interval = setInterval(() => {
      const { userId } = localStorage;
      if (!userId) return;
      get("notifications/unread", userId)
        .then((d) => d?.count !== undefined && setNotices(d.count))
        .catch(() => {});
      get("messages", userId)
        .then((d) => Array.isArray(d) && setMessages(unread(d)))
        .catch(() => {});
    }, 60000);
    return () => clearInterval(interval);
  }, []);
  return (
    <aside className="sticky top-0 h-screen w-[290px] min-w-[290px] flex-shrink-0 flex flex-col border-r border-border px-2 py-2 hidden md:flex">
      <div className="mb-2 px-4 py-2">
        <Link
          href="/home"
          aria-label={t("nav.home")}
          className="flex h-12 w-12 items-center justify-center rounded-full hover:bg-secondary/50 transition-colors"
        >
          <img src="/logo.png" alt="" className="h-8 w-8 object-contain" />
        </Link>
      </div>
      <nav className="flex flex-col gap-1 px-2">
        {(
          [
            [Home, "home", "/home"],
            [Search, "explore", "/explore"],
            // Without a view-login these pages only bounce to /login, so
            // point the nav straight there instead of looking usable.
            [Bell, "notifications", user ? "/notifications" : "/login", notices],
            [Mail, "messages", user ? "/messages" : "/login", messages],
            [List, "lists", "/lists"],
            [Bookmark, "bookmarks", user ? "/bookmarks" : "/login"],
            [Coins, "coins", "/wallet"],
            [User, "profile", user ? "/" + user.username : "/login"],
            [Settings, "settings", user ? "/settings" : "/login"],
          ] as const
        ).map(([Icon, key, href, n = 0]) => (
          <Link
            key={key}
            href={href}
            className="group flex items-center gap-4 rounded-full px-4 py-3 text-xl transition-colors hover:bg-secondary/50 text-foreground w-fit"
          >
            <div className="relative">
              <Icon className="h-7 w-7" strokeWidth={2.5} />
              {n > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#1d9bf0] px-1 text-[11px] font-bold text-white">
                  {n > 99 ? "99+" : n}
                </span>
              )}
            </div>
            <span className="font-bold pr-4 whitespace-nowrap">{t(`nav.${key}`)}</span>
          </Link>
        ))}
      </nav>
      <button
        type="button"
        onClick={() => setJoin(true)}
        className="post-button mt-4 w-[90%] self-center rounded-full py-3.5 text-center text-lg font-bold transition-transform active:scale-95 shadow-md"
      >
        {t("nav.joinMuse")}
      </button>
      <JoinModal isOpen={join} onClose={() => setJoin(false)} />
      <ViewLoginModal isOpen={login} onClose={() => setLogin(false)} />
      {user && (
        <div className="mt-auto mb-4 mx-2 relative">
          <div
            onClick={() => setMenu(!menu)}
            className="flex items-center gap-3 rounded-full p-3 hover:bg-secondary/50 cursor-pointer transition-colors"
          >
            <Avatar
              src={user.avatar}
              alt={user.displayName}
              c="h-10 w-10 rounded-full object-cover flex-shrink-0"
            />
            <div className="flex flex-col leading-tight">
              <div className="flex items-center gap-1">
                <span className="font-bold">{user.displayName}</span>
                <svg
                  viewBox="0 0 24 24"
                  aria-label={t("nav.verifiedAccount")}
                  className="h-4 w-4 fill-blue-500 text-blue-500"
                >
                  <g>
                    <path d={CHECK} />
                  </g>
                </svg>
              </div>
              <span className="text-sm text-muted-foreground">@{user.username}</span>
            </div>
            <MoreHorizontal className="ml-auto h-5 w-5" />
          </div>
          {menu && (
            <div
              ref={ref}
              className="absolute bottom-full left-0 right-0 mb-2 rounded-xl shadow-lg border border-border bg-background py-2 z-50 max-h-80 overflow-y-auto"
            >
              <div className="px-4 py-3 flex items-center gap-3 bg-secondary/30">
                <Avatar src={user.avatar} alt={user.displayName} />
                <div className="flex-1 min-w-0">
                  <p className="font-bold truncate">{user.displayName}</p>
                  <p className="text-sm text-muted-foreground truncate">@{user.username}</p>
                </div>
                <Check className="h-5 w-5 text-primary" />
              </div>
              {kept
                .filter((a) => !a.active)
                .map((a) => (
                  <Kept
                    key={a.userId}
                    a={a}
                    c="transition-colors border-t border-border text-left"
                    avatar="h-10 w-10 rounded-full object-cover"
                    before={() => setMenu(false)}
                  />
                ))}
              <AddLogin
                c=" transition-colors border-t border-border"
                size="h-10 w-10"
                onClick={() => {
                  setMenu(false);
                  setLogin(true);
                }}
              />
              {kept.some((a) => a.active) && (
                <>
                  <TokenActivity
                    c="px-4 py-3 hover:bg-secondary/50 border-t border-border"
                    before={() => setMenu(false)}
                  />
                  <EmergencyRevoke
                    username={user.username}
                    c="px-4 py-3 hover:bg-secondary/50 border-t border-border"
                    before={() => setMenu(false)}
                  />
                </>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full px-4 py-3 text-left hover:bg-secondary/50 font-bold text-destructive border-t border-border"
              >
                {t("nav.logoutFrom", { username: user.username })}
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
