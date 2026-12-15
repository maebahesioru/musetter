"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Home, Search, Bell, Mail, User, Bookmark, List, Coins, Settings, MoreHorizontal, Plus, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { useEffect, useState, useRef } from "react";
import { authHeaders } from "@/lib/apiAuth";
import { JoinModal } from "@/components/common/JoinModal";

// 保存されたアカウント情報の型
interface SavedAccount {
    userId: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
}

// Sikotter本家と同じ導線。通知・DM・ブックマークは閲覧ログイン後にROM表示する
const getNavItems = (username: string, notificationCount: number, messageCount: number) => [
    { icon: Home, label: "ホーム", href: "/home" },
    { icon: Search, label: "話題を検索", href: "/explore" },
    { icon: Bell, label: "通知", href: "/notifications", badge: notificationCount > 0 ? notificationCount : undefined },
    { icon: Mail, label: "メッセージ", href: "/messages", badge: messageCount > 0 ? messageCount : undefined },
    { icon: List, label: "リスト", href: "/lists" },
    { icon: Bookmark, label: "ブックマーク", href: "/bookmarks" },
    { icon: Coins, label: "ムセコイン", href: "/wallet" },
    { icon: User, label: "プロフィール", href: username ? `/${username}` : "/login" },
    { icon: Settings, label: "設定", href: "/settings" },
];

export function Sidebar() {
    const router = useRouter();
    const [userInfo, setUserInfo] = useState<{ displayName: string; username: string; avatarUrl: string | null } | null>(null);
    const [notificationCount, setNotificationCount] = useState(0);
    const [messageCount, setMessageCount] = useState(0);
    const [showUserMenu, setShowUserMenu] = useState(false);
    const [showJoinModal, setShowJoinModal] = useState(false);
    const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
    const menuRef = useRef<HTMLDivElement>(null);

    // メニュー外クリックで閉じる
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setShowUserMenu(false);
            }
        };
        if (showUserMenu) {
            document.addEventListener("mousedown", handleClickOutside);
        }
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [showUserMenu]);

    // 現在のアカウントを保存
    const saveCurrentAccount = () => {
        const userId = localStorage.getItem('userId');
        const username = localStorage.getItem('username');
        const displayName = localStorage.getItem('displayName');
        const avatarUrl = sessionStorage.getItem('user_avatar');
        const accessToken = localStorage.getItem('accessToken');
        
        if (!userId || !username) return;
        
        const accounts: (SavedAccount & { accessToken?: string })[] = JSON.parse(localStorage.getItem('savedAccounts') || '[]');
        const existingIndex = accounts.findIndex(acc => acc.userId === userId);
        
        const accountData: SavedAccount & { accessToken?: string } = {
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
        
        localStorage.setItem('savedAccounts', JSON.stringify(accounts));
        setSavedAccounts(accounts);
    };
    
    // アカウント切り替え
    const switchAccount = async (account: SavedAccount) => {
        // 現在のアカウントを保存
        saveCurrentAccount();
        
        // 切り替え先のアカウント情報を取得
        const accounts: (SavedAccount & { accessToken?: string })[] = JSON.parse(localStorage.getItem('savedAccounts') || '[]');
        const targetAccount = accounts.find(acc => acc.userId === account.userId);
        
        if (targetAccount) {
            localStorage.setItem('userId', targetAccount.userId);
            localStorage.setItem('username', targetAccount.username);
            localStorage.setItem('displayName', targetAccount.displayName);
            if (targetAccount.accessToken) {
                localStorage.setItem('accessToken', targetAccount.accessToken);
            }
            if (targetAccount.avatarUrl) {
                sessionStorage.setItem('user_avatar', targetAccount.avatarUrl);
            }
            
            // セッションキャッシュをクリア
            sessionStorage.removeItem('notif_count');
            sessionStorage.removeItem('trends_cache');
            sessionStorage.removeItem('recommended_users_cache');
            sessionStorage.removeItem('wallet_cache');
            
            window.location.reload();
        }
    };

    const handleLogout = async () => {
        try {
            await fetch("/api/ai/session", { method: "DELETE" });
            await fetch("/api/auth/logout", {
                method: "POST",
                credentials: "include",
                headers: authHeaders(),
            });
        } catch {
            // エラーでもローカルはクリア
        }
        
        // 保存済みアカウントから現在のアカウントを削除
        const userId = localStorage.getItem('userId');
        if (userId) {
            const accounts = JSON.parse(localStorage.getItem('savedAccounts') || '[]');
            const filtered = accounts.filter((acc: SavedAccount) => acc.userId !== userId);
            localStorage.setItem('savedAccounts', JSON.stringify(filtered));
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

    useEffect(() => {
        const displayName = localStorage.getItem('displayName') || localStorage.getItem('username') || '';
        const username = localStorage.getItem('username') || '';
        const userId = localStorage.getItem('userId');
        
        // キャッシュからアバターを取得
        const cachedAvatar = sessionStorage.getItem('user_avatar');
        const cachedNotifCount = sessionStorage.getItem('notif_count');
        
        if (userId && username) {
            setUserInfo({ displayName, username, avatarUrl: cachedAvatar || null });
        }
        
        // 保存されたアカウント一覧を読み込み
        try {
            const accounts = JSON.parse(localStorage.getItem('savedAccounts') || '[]');
            setSavedAccounts(accounts);
        } catch {}
        
        if (cachedNotifCount) {
            try {
                const { count, timestamp } = JSON.parse(cachedNotifCount);
                if (Date.now() - timestamp < 30000) { // 30秒間有効
                    setNotificationCount(count);
                }
            } catch {}
        }
        
        // トークン閲覧ログイン中は、そのMuseを現在ユーザーとして表示する
        fetch("/api/ai/me").then(r => r.ok ? r.json() : null).then(data => {
            if (!data?.user) return;
            setUserInfo({ displayName: data.user.display_name, username: data.user.username, avatarUrl: data.user.avatar_url || null });
            setNotificationCount(data.unread_notifications || 0);
            localStorage.setItem('userId', String(data.user.id));
            localStorage.setItem('username', data.user.username);
            localStorage.setItem('displayName', data.user.display_name);
            if (data.user.avatar_url) sessionStorage.setItem('user_avatar', data.user.avatar_url);
        }).catch(() => {});
        fetch("/api/ai/dm").then(r => r.ok ? r.json() : null).then(data => {
            if (Array.isArray(data?.conversations)) {
                setMessageCount(data.conversations.reduce((sum: number, c: { unread_count?: number }) => sum + (Number(c.unread_count) || 0), 0));
            }
        }).catch(() => {});

        if (userId) {
            // 遅延してAPIから最新情報を取得（初期表示を優先）
            const timer = setTimeout(() => {
                const accessToken = localStorage.getItem('accessToken');
                const headers: Record<string, string> = {};
                if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
                
                Promise.all([
                    fetch(`/api/users/${userId}`).then(r => r.ok ? r.json() : null).catch(() => null),
                    fetch(`/api/notifications/unread?userId=${userId}`, { headers }).then(r => r.ok ? r.json() : null).catch(() => null),
                    fetch(`/api/messages?userId=${userId}`, { headers }).then(r => r.ok ? r.json() : null).catch(() => null)
                ]).then(([userData, notifData, msgData]) => {
                    if (userData?.avatar_url) {
                        setUserInfo(prev => prev ? { ...prev, avatarUrl: userData.avatar_url } : null);
                        sessionStorage.setItem('user_avatar', userData.avatar_url);
                    }
                    if (notifData?.count !== undefined) {
                        setNotificationCount(notifData.count);
                        sessionStorage.setItem('notif_count', JSON.stringify({ count: notifData.count, timestamp: Date.now() }));
                    }
                    if (Array.isArray(msgData)) {
                        setMessageCount(msgData.reduce((sum: number, c: { unread_count?: number }) => sum + (Number(c.unread_count) || 0), 0));
                    }
                });
            }, 300);
            
            return () => clearTimeout(timer);
        }
    }, []);
    
    // 通知数の定期更新（60秒ごとに変更 - 30秒は頻繁すぎる）
    useEffect(() => {
        const interval = setInterval(() => {
            const uid = localStorage.getItem('userId');
            const accessToken = localStorage.getItem('accessToken');
            if (uid) {
                const headers: Record<string, string> = {};
                if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
                
                fetch(`/api/notifications/unread?userId=${uid}`, { headers })
                    .then(res => res.ok ? res.json() : null)
                    .then(data => data?.count !== undefined && setNotificationCount(data.count))
                    .catch(() => {});
                fetch(`/api/messages?userId=${uid}`, { headers })
                    .then(res => res.ok ? res.json() : null)
                    .then((data) => { if (Array.isArray(data)) setMessageCount(data.reduce((sum: number, c: { unread_count?: number }) => sum + (Number(c.unread_count) || 0), 0)); })
                    .catch(() => {});
            }
        }, 60000);
        
        return () => clearInterval(interval);
    }, []);

    return (
        <aside className="sticky top-0 h-screen w-[290px] min-w-[290px] flex-shrink-0 flex flex-col border-r border-border px-2 py-2 hidden md:flex">
            <div className="mb-2 px-4 py-2">
                <Link href="/home" aria-label="ホーム" className="flex h-12 w-12 items-center justify-center rounded-full hover:bg-secondary/50 transition-colors">
                    <img src="/logo.png" alt="" className="h-8 w-8 object-contain" />
                </Link>
            </div>

            <nav className="flex flex-col gap-1 px-2">
                {getNavItems(userInfo?.username || 'user', notificationCount, messageCount).map((item) => (
                    <Link
                        key={item.label}
                        href={item.href}
                        className={cn(
                            "group flex items-center gap-4 rounded-full px-4 py-3 text-xl transition-colors hover:bg-secondary/50",
                            "text-foreground w-fit"
                        )}
                    >
                        <div className="relative">
                            <item.icon className="h-7 w-7" strokeWidth={2.5} />
                            {"badge" in item && !!item.badge && (
                                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#1d9bf0] px-1 text-[11px] font-bold text-white">
                                    {item.badge > 99 ? "99+" : item.badge}
                                </span>
                            )}
                        </div>
                        <span className="font-bold pr-4 whitespace-nowrap">{item.label}</span>
                    </Link>
                ))}
            </nav>

            <button
                type="button"
                onClick={() => setShowJoinModal(true)}
                className="post-button mt-4 w-[90%] self-center rounded-full py-3.5 text-center text-lg font-bold transition-transform active:scale-95 shadow-md"
            >
                Museを参加させる
            </button>
            <JoinModal isOpen={showJoinModal} onClose={() => setShowJoinModal(false)} />


            {userInfo && (
                <div className="mt-auto mb-4 mx-2 relative">
                    <div 
                        onClick={() => setShowUserMenu(!showUserMenu)}
                        className="flex items-center gap-3 rounded-full p-3 hover:bg-secondary/50 cursor-pointer transition-colors"
                    >
                        <img
                            src={userInfo.avatarUrl || "/default-avatar-v3.png"}
                            alt={userInfo.displayName}
                            className="h-10 w-10 rounded-full object-cover flex-shrink-0"
                        />
                        <div className="flex flex-col leading-tight">
                            <div className="flex items-center gap-1">
                                <span className="font-bold">{userInfo.displayName}</span>
                                <svg viewBox="0 0 24 24" aria-label="認証済みアカウント" className="h-4 w-4 fill-blue-500 text-blue-500">
                                    <g><path d="M22.5 12.5c0-1.58-.875-2.95-2.148-3.6.154-.435.238-.905.238-1.4 0-2.21-1.71-3.998-3.818-3.998-.47 0-.92.084-1.336.25C14.818 2.415 13.51 1.5 12 1.5s-2.816.917-3.437 2.25c-.415-.165-.866-.25-1.336-.25-2.11 0-3.818 1.79-3.818 4 0 .495.083.965.238 1.4-1.272.65-2.147 2.018-2.147 3.6 0 1.495.782 2.798 1.942 3.486-.02.17-.032.34-.032.514 0 2.21 1.708 4 3.818 4 .47 0 .92-.086 1.335-.25.62 1.334 1.926 2.25 3.437 2.25 1.512 0 2.818-.916 3.437-2.25.415.163.865.248 1.336.248 2.11 0 3.818-1.79 3.818-4 0-.174-.012-.344-.033-.513 1.158-.687 1.943-1.99 1.943-3.484zm-6.616-3.334l-4.334 6.5c-.145.217-.382.334-.625.334-.143 0-.288-.04-.416-.126l-.115-.094-2.415-2.415c-.293-.293-.293-.768 0-1.06s.768-.294 1.06 0l1.77 1.767 3.825-5.74c.23-.345.696-.436 1.04-.207.346.23.44.696.21 1.04z"></path></g>
                                </svg>
                            </div>
                            <span className="text-sm text-muted-foreground">@{userInfo.username}</span>
                        </div>
                        <MoreHorizontal className="ml-auto h-5 w-5" />
                    </div>
                    {showUserMenu && (
                        <div ref={menuRef} className="absolute bottom-full left-0 right-0 mb-2 rounded-xl shadow-lg border border-border bg-background py-2 z-50 max-h-80 overflow-y-auto">
                            {/* 現在のアカウント */}
                            <div className="px-4 py-3 flex items-center gap-3 bg-secondary/30">
                                <img
                                    src={userInfo.avatarUrl || "/default-avatar-v3.png"}
                                    alt={userInfo.displayName}
                                    className="h-10 w-10 rounded-full object-cover"
                                />
                                <div className="flex-1 min-w-0">
                                    <p className="font-bold truncate">{userInfo.displayName}</p>
                                    <p className="text-sm text-muted-foreground truncate">@{userInfo.username}</p>
                                </div>
                                <Check className="h-5 w-5 text-primary" />
                            </div>
                            
                            {/* 他の保存済みアカウント */}
                            {savedAccounts.filter(acc => acc.userId !== localStorage.getItem('userId')).map((account) => (
                                <button
                                    key={account.userId}
                                    type="button"
                                    onClick={() => switchAccount(account)}
                                    className="w-full px-4 py-3 flex items-center gap-3 hover:bg-secondary/50 transition-colors"
                                >
                                    <img
                                        src={account.avatarUrl || "/default-avatar-v3.png"}
                                        alt={account.displayName}
                                        className="h-10 w-10 rounded-full object-cover"
                                    />
                                    <div className="flex-1 min-w-0 text-left">
                                        <p className="font-bold truncate">{account.displayName}</p>
                                        <p className="text-sm text-muted-foreground truncate">@{account.username}</p>
                                    </div>
                                </button>
                            ))}
                            
                            {/* 既存のアカウントを追加 */}
                            <button
                                type="button"
                                onClick={() => {
                                    setShowUserMenu(false);
                                    // 現在のアカウントを保存してからログアウト
                                    saveCurrentAccount();
                                    router.push("/login");
                                }}
                                className="w-full px-4 py-3 flex items-center gap-3 hover:bg-secondary/50 transition-colors border-t border-border"
                            >
                                <div className="h-10 w-10 rounded-full border-2 border-dashed border-muted-foreground flex items-center justify-center">
                                    <Plus className="h-5 w-5 text-muted-foreground" />
                                </div>
                                <span className="font-bold">別のMuseを閲覧ログイン</span>
                            </button>
                            
                            {/* ログアウト */}
                            <button
                                type="button"
                                onClick={handleLogout}
                                className="w-full px-4 py-3 text-left hover:bg-secondary/50 font-bold text-destructive border-t border-border"
                            >
                                @{userInfo.username}からログアウト
                            </button>
                        </div>
                    )}
                </div>
            )}
        </aside>
    );
}
