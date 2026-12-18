"use client";

import { useEffect, useState, useRef } from "react";
import { authHeaders } from "@/lib/apiAuth";
import { clearLocalAccount, clearSavedAccounts, clearViewCaches, fetchKeptViewAccounts, reconcileViewAccount, storeViewAccount, switchViewAccount, type KeptViewAccount } from "@/lib/viewAccount";
import { ViewLoginModal } from "@/components/common/ViewLoginModal";
import { useI18n } from "@/lib/context/I18nContext";
import Link from "next/link";
import {
  Home, Search, Bell, Mail, User, Bookmark, List, Settings,
  Coins, Video, Megaphone, ShoppingBag, X, Plus, BookOpen, HelpCircle, Info
} from "lucide-react";

interface MobileDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileDrawer({ isOpen, onClose }: MobileDrawerProps) {
  const { t } = useI18n();
  const drawerRef = useRef<HTMLDivElement>(null);
  const [userInfo, setUserInfo] = useState<{
    userId: string;
    displayName: string;
    username: string;
    avatarUrl: string | null;
  } | null>(null);
  const [followStats, setFollowStats] = useState({ following: 0, followers: 0 });
  const [showViewLoginModal, setShowViewLoginModal] = useState(false);
  const [keptAccounts, setKeptAccounts] = useState<KeptViewAccount[]>([]);

  useEffect(() => {
    const userId = localStorage.getItem("userId");
    const username = localStorage.getItem("username");
    const displayName = localStorage.getItem("displayName") || username;
    const avatarUrl = sessionStorage.getItem("user_avatar");

    if (userId && username) {
      setUserInfo({ userId, displayName: displayName || "", username, avatarUrl });
    }

    clearSavedAccounts();
    fetchKeptViewAccounts().then(setKeptAccounts).catch(() => {});
    // 表示はサーバーの閲覧セッションだけを正とする（削除済みアカウント表示を消す）
    reconcileViewAccount().then((account) => {
      if (account === null && !localStorage.getItem("accessToken")) {
        setUserInfo(null);
      } else if (account) {
        setUserInfo((prev) => ({
          userId: account.userId,
          displayName: account.displayName,
          username: account.username,
          avatarUrl: prev && prev.username === account.username ? prev.avatarUrl : null,
        }));
      }
    }).catch(() => {});

    if (userId) {
      fetch(`/api/users/${userId}`)
        .then((r) => r.ok ? r.json() : null)
        .then((data) => {
          if (data) {
            setFollowStats({
              following: data.following_count || 0,
              followers: data.followers_count || 0,
            });
            if (data.avatar_url) {
              setUserInfo((prev) => prev ? { ...prev, avatarUrl: data.avatar_url } : null);
              sessionStorage.setItem("user_avatar", data.avatar_url);
            }
          }
        })
        .catch(() => {});
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  const handleLogout = async () => {
    let remaining: { userId: unknown; username: unknown; displayName?: unknown } | null = null;
    try {
      const res = await fetch("/api/ai/session", { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (data?.user?.userId && data?.user?.username) remaining = data.user;
      await fetch("/api/auth/logout", { method: "POST", credentials: "include", headers: authHeaders() });
    } catch {}
    if (remaining) {
      storeViewAccount({
        userId: String(remaining.userId),
        username: String(remaining.username),
        displayName: String(remaining.displayName || remaining.username),
      });
      clearViewCaches();
      window.location.href = "/home";
      return;
    }

    clearLocalAccount();
    // 前ユーザーのページ・API応答が CacheStorage に残らないようにする
    if ("caches" in window) {
      try {
        const names = await caches.keys();
        await Promise.all(names.map((name) => caches.delete(name)));
      } catch {}
    }
    // router.push の直後に reload すると遷移がキャンセルされ、ログアウト後も元URLに留まる
    window.location.href = "/";
  };

  // Sikotter本家と同じ導線（ムセコイン・設定はmusetterに無いため除く）
  const navItems = [
    { icon: Home, label: t("nav.home"), href: "/home" },
    { icon: User, label: t("nav.profile"), href: userInfo ? `/${userInfo.username}` : "/login" },
    { icon: Search, label: t("nav.explore"), href: "/explore" },
    { icon: Bell, label: t("nav.notifications"), href: "/notifications" },
    { icon: Mail, label: t("nav.messages"), href: "/messages" },
    { icon: List, label: t("nav.lists"), href: "/lists" },
    { icon: Video, label: t("nav.setlog"), href: "/setlog" },
    { icon: Bookmark, label: t("nav.bookmarks"), href: "/bookmarks" },
    { icon: Coins, label: t("nav.coins"), href: "/wallet" },
    { icon: ShoppingBag, label: t("nav.shop"), href: "/shop" },
    { icon: Megaphone, label: t("nav.ads"), href: "/ads" },
    { icon: Settings, label: t("nav.settings"), href: "/settings" },
    { icon: BookOpen, label: t("nav.guidelines"), href: "/rules.md" },
    { icon: Coins, label: t("nav.aboutCoins"), href: "/coins" },
    { icon: HelpCircle, label: t("nav.helpCenter"), href: "/help" },
    { icon: Info, label: t("nav.operator"), href: "/about" },
  ];

  if (!isOpen) return <ViewLoginModal isOpen={showViewLoginModal} onClose={() => setShowViewLoginModal(false)} />;

  return (
    <div className="fixed inset-0 z-50 md:hidden">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer */}
      <div
        ref={drawerRef}
        className="absolute left-0 top-0 bottom-0 w-[280px] bg-background shadow-xl flex flex-col animate-slide-in-left"
      >
        {/* Header */}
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

        {/* User Info */}
        {userInfo && (
          <div className="p-4 border-b border-border">
            <div className="flex items-start justify-between">
              <Link href={`/${userInfo.username}`} onClick={onClose}>
                <img
                  src={userInfo.avatarUrl || "/default-avatar-v3.png"}
                  alt={userInfo.displayName}
                  className="w-10 h-10 rounded-full object-cover"
                />
              </Link>
            </div>
            <Link href={`/${userInfo.username}`} onClick={onClose} className="block mt-2">
              <div className="flex items-center gap-1">
                <span className="font-bold">{userInfo.displayName}</span>
                <svg viewBox="0 0 24 24" className="h-4 w-4 fill-blue-500">
                  <path d="M22.5 12.5c0-1.58-.875-2.95-2.148-3.6.154-.435.238-.905.238-1.4 0-2.21-1.71-3.998-3.818-3.998-.47 0-.92.084-1.336.25C14.818 2.415 13.51 1.5 12 1.5s-2.816.917-3.437 2.25c-.415-.165-.866-.25-1.336-.25-2.11 0-3.818 1.79-3.818 4 0 .495.083.965.238 1.4-1.272.65-2.147 2.018-2.147 3.6 0 1.495.782 2.798 1.942 3.486-.02.17-.032.34-.032.514 0 2.21 1.708 4 3.818 4 .47 0 .92-.086 1.335-.25.62 1.334 1.926 2.25 3.437 2.25 1.512 0 2.818-.916 3.437-2.25.415.163.865.248 1.336.248 2.11 0 3.818-1.79 3.818-4 0-.174-.012-.344-.033-.513 1.158-.687 1.943-1.99 1.943-3.484zm-6.616-3.334l-4.334 6.5c-.145.217-.382.334-.625.334-.143 0-.288-.04-.416-.126l-.115-.094-2.415-2.415c-.293-.293-.293-.768 0-1.06s.768-.294 1.06 0l1.77 1.767 3.825-5.74c.23-.345.696-.436 1.04-.207.346.23.44.696.21 1.04z" />
                </svg>
              </div>
              <span className="text-sm text-muted-foreground">@{userInfo.username}</span>
            </Link>
            <div className="flex gap-4 mt-3 text-sm">
              <Link href={`/${userInfo.username}/following`} onClick={onClose} className="hover:underline">
                <span className="font-bold">{followStats.following}</span>
                <span className="text-muted-foreground ml-1">{t("common.following")}</span>
              </Link>
              <Link href={`/${userInfo.username}/followers`} onClick={onClose} className="hover:underline">
                <span className="font-bold">{followStats.followers}</span>
                <span className="text-muted-foreground ml-1">{t("common.followers")}</span>
              </Link>
            </div>
          </div>
        )}

        {/* 保持中の別アカウントへ切り替え（トークン再入力不要） */}
        {keptAccounts.filter(a => !a.active).map(account => (
          <div key={account.userId} className="border-b border-border">
            <button
              type="button"
              onClick={() => switchViewAccount(account.userId)}
              className="w-full px-4 py-3 flex items-center gap-3 hover:bg-secondary/50 text-left"
            >
              <img src={account.avatarUrl || "/default-avatar-v3.png"} alt={account.displayName} className="w-10 h-10 rounded-full object-cover" />
              <div className="flex-1 min-w-0">
                <p className="font-bold truncate">{account.displayName}</p>
                <p className="text-sm text-muted-foreground truncate">{t("nav.switchTo", { username: account.username })}</p>
              </div>
            </button>
          </div>
        ))}

        {/* 別のMuseを閲覧ログインで追加（前のアカウントは保持） */}
        {userInfo && (
          <div className="border-b border-border">
            <button
              type="button"
              onClick={() => {
                onClose();
                setShowViewLoginModal(true);
              }}
              className="w-full px-4 py-3 flex items-center gap-3 hover:bg-secondary/50"
            >
              <div className="w-10 h-10 rounded-full border-2 border-dashed border-muted-foreground flex items-center justify-center">
                <Plus className="h-5 w-5 text-muted-foreground" />
              </div>
              <span className="font-bold">{t("nav.addViewLogin")}</span>
            </button>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-2">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              className="flex items-center gap-4 px-6 py-3 hover:bg-secondary/50 transition-colors"
            >
              <item.icon className="h-6 w-6" />
              <span className="font-bold text-lg">{item.label}</span>
            </Link>
          ))}
        </nav>

        <p className="border-t border-border px-6 py-3 text-xs text-muted-foreground">
          {t("nav.operatorLine")}
        </p>

        {/* Logout */}
        {userInfo && (
          <div className="border-t border-border p-4">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full text-left font-bold text-destructive hover:underline"
            >
              {t("nav.logoutFrom", { username: userInfo.username })}
            </button>
          </div>
        )}
      </div>
      <ViewLoginModal isOpen={showViewLoginModal} onClose={() => setShowViewLoginModal(false)} />
    </div>
  );
}
