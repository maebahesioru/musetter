"use client";

import {
  Bell,
  Bookmark,
  BookOpen,
  Coins,
  HelpCircle,
  Home,
  Info,
  List,
  Mail,
  Megaphone,
  Search,
  Settings,
  ShoppingBag,
  User,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Avatar, CHECK } from "@/components/base";
import { ViewLoginModal } from "@/components/common/ViewLoginModal";
import { getJson } from "@/lib/apiAuth";
import { useI18n } from "@/lib/context/I18nContext";
import {
  clearSavedAccounts,
  fetchKeptViewAccounts,
  handleLogout,
  reconcileViewAccount,
  type KeptViewAccount,
} from "@/lib/viewAccount";

import { AddLogin, EmergencyRevoke, Kept, TokenActivity } from "./account";

export function MobileDrawer({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { t } = useI18n(),
    [user, setUser] = useState<{
      displayName: string;
      username: string;
      avatar?: string | null;
    } | null>(null),
    [stats, setStats] = useState([0, 0]),
    [login, setLogin] = useState(false),
    [kept, setKept] = useState<KeptViewAccount[]>([]);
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
    fetchKeptViewAccounts().then(setKept);
    reconcileViewAccount().then((a) => {
      if (a === null && !localStorage.accessToken) setUser(null);
      else if (a) setUser((p) => ({ ...a, avatar: p?.username === a.username ? p.avatar : null }));
    });
    if (userId)
      getJson("/api/users/" + userId)
        .then((d) => {
          if (!d) return;
          setStats([d.following_count || 0, d.followers_count || 0]);
          if (!d.avatar_url) return;
          setUser((p) => p && { ...p, avatar: d.avatar_url });
          sessionStorage.user_avatar = d.avatar_url;
        })
        .catch(() => {});
  }, [isOpen]);
  useEffect(() => {
    document.body.style.overflow = isOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);
  const modal = <ViewLoginModal isOpen={login} onClose={() => setLogin(false)} />,
    me = "/" + user?.username;
  if (!isOpen) return modal;
  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <div
        className="absolute inset-0 bg-black/50 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="absolute left-0 top-0 bottom-0 w-[280px] bg-background shadow-xl flex flex-col animate-slide-in-left">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <span className="font-bold text-lg">{t("nav.accountInfo")}</span>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-secondary/50"
            aria-label={t("nav.close")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {user && (
          <div className="p-4 border-b border-border">
            <div className="flex items-start justify-between">
              <Link href={me} onClick={onClose}>
                <Avatar
                  src={user.avatar}
                  alt={user.displayName}
                  c="w-10 h-10 rounded-full object-cover"
                />
              </Link>
            </div>
            <Link href={me} onClick={onClose} className="block mt-2">
              <div className="flex items-center gap-1">
                <span className="font-bold">{user.displayName}</span>
                <svg viewBox="0 0 24 24" className="h-4 w-4 fill-blue-500">
                  <path d={CHECK} />
                </svg>
              </div>
              <span className="text-sm text-muted-foreground">@{user.username}</span>
            </Link>
            <div className="flex gap-4 mt-3 text-sm">
              {(["following", "followers"] as const).map((k, i) => (
                <Link key={k} href={`${me}/${k}`} onClick={onClose} className="hover:underline">
                  <span className="font-bold">{stats[i]}</span>
                  <span className="text-muted-foreground ml-1">{t(`common.${k}`)}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
        {kept
          .filter((a) => !a.active)
          .map((a) => (
            <div key={a.userId} className="border-b border-border">
              <Kept a={a} c="text-left" avatar="w-10 h-10 rounded-full object-cover" />
            </div>
          ))}
        {user && (
          <div className="border-b border-border">
            <AddLogin
              c=""
              size="w-10 h-10"
              onClick={() => {
                onClose();
                setLogin(true);
              }}
            />
          </div>
        )}
        <nav className="flex-1 overflow-y-auto py-2">
          {(
            [
              [Home, "home", "/home"],
              [User, "profile", user ? me : "/login"],
              [Search, "explore", "/explore"],
              [Bell, "notifications", "/notifications"],
              [Mail, "messages", "/messages"],
              [List, "lists", "/lists"],
              [Bookmark, "bookmarks", "/bookmarks"],
              [Coins, "coins", "/wallet"],
              [ShoppingBag, "shop", "/shop"],
              [Megaphone, "ads", "/ads"],
              [Settings, "settings", "/settings"],
              [BookOpen, "guidelines", "/rules.md"],
              [Coins, "aboutCoins", "/coins"],
              [HelpCircle, "helpCenter", "/help"],
              [Info, "operator", "/about"],
            ] as const
          ).map(([Icon, key, href]) => (
            <Link
              key={href}
              href={href}
              onClick={onClose}
              className="flex items-center gap-4 px-6 py-3 hover:bg-secondary/50 transition-colors"
            >
              <Icon className="h-6 w-6" />
              <span className="font-bold text-lg">{t(`nav.${key}`)}</span>
            </Link>
          ))}
        </nav>
        <p className="border-t border-border px-6 py-3 text-xs text-muted-foreground">
          {t("nav.operatorLine")}
        </p>
        {user && kept.some((a) => a.active) && (
          <div className="border-t border-border p-4 pb-0">
            <TokenActivity c="hover:underline py-1" />
            <EmergencyRevoke username={user.username} c="hover:underline" />
          </div>
        )}
        {user && (
          <div className="border-t border-border p-4">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full text-left font-bold text-destructive hover:underline"
            >
              {t("nav.logoutFrom", { username: user.username })}
            </button>
          </div>
        )}
      </div>
      {modal}
    </div>
  );
}
