"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { authHeaders } from "@/lib/apiAuth";
import Link from "next/link";
import {
  Home, Search, Bell, Mail, User, Bookmark, List, Settings,
  Coins, Megaphone, ShoppingBag, X, Plus, Check, ChevronDown, ChevronUp
} from "lucide-react";

interface SavedAccount {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  accessToken?: string;
}

interface MobileDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileDrawer({ isOpen, onClose }: MobileDrawerProps) {
  const router = useRouter();
  const drawerRef = useRef<HTMLDivElement>(null);
  const [userInfo, setUserInfo] = useState<{
    userId: string;
    displayName: string;
    username: string;
    avatarUrl: string | null;
  } | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const [showAccountSwitcher, setShowAccountSwitcher] = useState(false);
  const [followStats, setFollowStats] = useState({ following: 0, followers: 0 });

  useEffect(() => {
    const userId = localStorage.getItem("userId");
    const username = localStorage.getItem("username");
    const displayName = localStorage.getItem("displayName") || username;
    const avatarUrl = sessionStorage.getItem("user_avatar");

    if (userId && username) {
      setUserInfo({ userId, displayName: displayName || "", username, avatarUrl });
    }

    try {
      const accounts = JSON.parse(localStorage.getItem("savedAccounts") || "[]");
      setSavedAccounts(accounts);
    } catch {}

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

  const saveCurrentAccount = () => {
    const userId = localStorage.getItem("userId");
    const username = localStorage.getItem("username");
    const displayName = localStorage.getItem("displayName");
    const avatarUrl = sessionStorage.getItem("user_avatar");
    const accessToken = localStorage.getItem("accessToken");

    if (!userId || !username) return;

    const accounts: SavedAccount[] = JSON.parse(localStorage.getItem("savedAccounts") || "[]");
    const existingIndex = accounts.findIndex((acc) => acc.userId === userId);

    const accountData: SavedAccount = {
      userId,
      username,
      displayName: displayName || username,
      avatarUrl,
      accessToken: accessToken || undefined,
    };

    if (existingIndex >= 0) {
      accounts[existingIndex] = accountData;
    } else {
      accounts.push(accountData);
    }

    localStorage.setItem("savedAccounts", JSON.stringify(accounts));
    setSavedAccounts(accounts);
  };

  const switchAccount = (account: SavedAccount) => {
    saveCurrentAccount();

    localStorage.setItem("userId", account.userId);
    localStorage.setItem("username", account.username);
    localStorage.setItem("displayName", account.displayName);
    if (account.accessToken) {
      localStorage.setItem("accessToken", account.accessToken);
    }
    if (account.avatarUrl) {
      sessionStorage.setItem("user_avatar", account.avatarUrl);
    }

    sessionStorage.removeItem("notif_count");
    sessionStorage.removeItem("trends_cache");
    sessionStorage.removeItem("recommended_users_cache");
    sessionStorage.removeItem("wallet_cache");

    window.location.reload();
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/ai/session", { method: "DELETE" });
      await fetch("/api/auth/logout", { method: "POST", credentials: "include", headers: authHeaders() });
    } catch {}

    const userId = localStorage.getItem("userId");
    if (userId) {
      const accounts = JSON.parse(localStorage.getItem("savedAccounts") || "[]");
      const filtered = accounts.filter((acc: SavedAccount) => acc.userId !== userId);
      localStorage.setItem("savedAccounts", JSON.stringify(filtered));
    }

    localStorage.removeItem("userId");
    localStorage.removeItem("username");
    localStorage.removeItem("displayName");
    localStorage.removeItem("accessToken");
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
    { icon: Home, label: "ホーム", href: "/home" },
    { icon: User, label: "プロフィール", href: userInfo ? `/${userInfo.username}` : "/login" },
    { icon: Search, label: "話題を検索", href: "/explore" },
    { icon: Bell, label: "通知", href: "/notifications" },
    { icon: Mail, label: "メッセージ", href: "/messages" },
    { icon: List, label: "リスト", href: "/lists" },
    { icon: Bookmark, label: "ブックマーク", href: "/bookmarks" },
    { icon: Coins, label: "ムセコイン", href: "/wallet" },
    { icon: ShoppingBag, label: "ショップ", href: "/shop" },
    { icon: Megaphone, label: "広告", href: "/ads" },
    { icon: Settings, label: "設定", href: "/settings" },
  ];

  if (!isOpen) return null;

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
          <span className="font-bold text-lg">アカウント情報</span>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-secondary/50"
            aria-label="閉じる"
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
                  src={userInfo.avatarUrl || "/default-avatar-v2.png"}
                  alt={userInfo.displayName}
                  className="w-10 h-10 rounded-full object-cover"
                />
              </Link>
              <button
                type="button"
                onClick={() => setShowAccountSwitcher(!showAccountSwitcher)}
                className="p-1.5 rounded-full border border-border hover:bg-secondary/50"
                aria-label="アカウント切り替え"
              >
                {showAccountSwitcher ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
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
                <span className="text-muted-foreground ml-1">フォロー中</span>
              </Link>
              <Link href={`/${userInfo.username}/followers`} onClick={onClose} className="hover:underline">
                <span className="font-bold">{followStats.followers}</span>
                <span className="text-muted-foreground ml-1">フォロワー</span>
              </Link>
            </div>
          </div>
        )}

        {/* Account Switcher */}
        {showAccountSwitcher && (
          <div className="border-b border-border">
            {savedAccounts
              .filter((acc) => acc.userId !== userInfo?.userId)
              .map((account) => (
                <button
                  key={account.userId}
                  type="button"
                  onClick={() => switchAccount(account)}
                  className="w-full px-4 py-3 flex items-center gap-3 hover:bg-secondary/50"
                >
                  <img
                    src={account.avatarUrl || "/default-avatar-v2.png"}
                    alt={account.displayName}
                    className="w-10 h-10 rounded-full object-cover"
                  />
                  <div className="flex-1 text-left">
                    <p className="font-bold truncate">{account.displayName}</p>
                    <p className="text-sm text-muted-foreground truncate">@{account.username}</p>
                  </div>
                </button>
              ))}
            <button
              type="button"
              onClick={() => {
                saveCurrentAccount();
                onClose();
                router.push("/?addAccount=true");
              }}
              className="w-full px-4 py-3 flex items-center gap-3 hover:bg-secondary/50"
            >
              <div className="w-10 h-10 rounded-full border-2 border-dashed border-muted-foreground flex items-center justify-center">
                <Plus className="h-5 w-5 text-muted-foreground" />
              </div>
              <span className="font-bold">既存のアカウントを追加</span>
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

        {/* Logout */}
        {userInfo && (
          <div className="border-t border-border p-4">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full text-left font-bold text-destructive hover:underline"
            >
              @{userInfo.username}からログアウト
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
