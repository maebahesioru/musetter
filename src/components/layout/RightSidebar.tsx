"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Search, Coins, Megaphone, ExternalLink, Smartphone, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/lib/context/AuthContext";
import { authHeaders } from "@/lib/apiAuth";

interface Trend {
    id: number;
    category: string;
    title: string;
    posts: string | null;
}

interface RecommendedUser {
    id: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
    bio: string | null;
    is_verified?: number;
}

interface Ad {
    id: number;
    user_id: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
    content: string;
    image_url: string | null;
    link_url: string | null;
}

interface DmConversation {
    id: number;
    updated_at: string;
    last_message: string | null;
    last_message_at: string | null;
    unread_count: number;
    participants: { id: number; username: string; display_name: string; avatar_url: string | null }[];
}

export function RightSidebar() {
    const router = useRouter();
    const { user, getAuthHeaders } = useAuth();
    const [searchQuery, setSearchQuery] = useState("");
    const [trends, setTrends] = useState<Trend[]>([]);
    const [recommendedUsers, setRecommendedUsers] = useState<RecommendedUser[]>([]);
    // おすすめユーザーのページ送り（North 風に ‹ › で連打して巡回できる）
    const [usersPage, setUsersPage] = useState(0);
    const [loading, setLoading] = useState(true);
    const [usersLoading, setUsersLoading] = useState(true);
    const [walletBalance, setWalletBalance] = useState<number | null>(null);
    const [ads, setAds] = useState<Ad[]>([]);
    const [dmOpen, setDmOpen] = useState(false);
    const [dmConversations, setDmConversations] = useState<DmConversation[]>([]);
    const [dmLoading, setDmLoading] = useState(false);

    // SSR 済み HTML とハイドレーション結果を一致させるためのフラグ。
    // AuthProvider は useEffect で localStorage を読み込むため、Suspense 配下で
    // 遅れてハイドレーションされるこのコンポーネントでは user が既に非 null になり、
    // サーバー HTML に無い要素をクライアントが作って hydration mismatch になる。
    const [mounted, setMounted] = useState(false);
    useEffect(() => {
        setMounted(true);
    }, []);

    // 右下のメッセージ欄: 会話一覧を30秒ごとに取り直して未読バッジを更新する
    useEffect(() => {
        if (!user) return;
        let cancelled = false;
        const loadConversations = async () => {
            try {
                const res = await fetch(`/api/messages?userId=${user.id}`, { headers: getAuthHeaders() });
                if (!res.ok) return;
                const data = await res.json();
                if (!cancelled && Array.isArray(data)) setDmConversations(data as DmConversation[]);
            } catch {
                /* 通信失敗時は直前の一覧を保持する */
            } finally {
                if (!cancelled) setDmLoading(false);
            }
        };
        if (dmOpen) setDmLoading(true);
        loadConversations();
        const timer = setInterval(loadConversations, 30000);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [user, getAuthHeaders]);

    const dmUnread = dmConversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);

    // おすすめユーザーのページ送り用の派生値
    const USERS_PER_PAGE = 3;
    const usersTotalPages = Math.max(1, Math.ceil(recommendedUsers.length / USERS_PER_PAGE));
    const usersSafePage = usersTotalPages > 0 ? usersPage % usersTotalPages : 0;
    const visibleUsers = recommendedUsers.slice(
        usersSafePage * USERS_PER_PAGE,
        usersSafePage * USERS_PER_PAGE + USERS_PER_PAGE
    );

    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        if (searchQuery.trim()) {
            router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
        }
    };

    useEffect(() => {
        // キャッシュからまず表示（即座にUI表示）
        const cachedTrends = sessionStorage.getItem('trends_cache');
        const cachedUsers = sessionStorage.getItem('recommended_users_cache');
        const cachedWallet = sessionStorage.getItem('wallet_cache');
        
        if (cachedTrends) {
            try {
                const { data, timestamp } = JSON.parse(cachedTrends);
                if (Date.now() - timestamp < 60000) { // 1分間有効
                    setTrends(data);
                    setLoading(false);
                }
            } catch {}
        }
        if (cachedUsers) {
            try {
                const { data, timestamp } = JSON.parse(cachedUsers);
                if (Date.now() - timestamp < 60000) {
                    setRecommendedUsers(data);
                    setUsersLoading(false);
                }
            } catch {}
        }
        if (cachedWallet) {
            try {
                const { data, timestamp } = JSON.parse(cachedWallet);
                if (Date.now() - timestamp < 30000) { // 30秒間有効
                    setWalletBalance(data);
                }
            } catch {}
        }
        
        // バックグラウンドで最新データを取得
        const fetchData = async () => {
            // 並列で全データを取得
            const [trendsData, usersData] = await Promise.all([
                fetch("/api/trends").then(r => r.ok ? r.json() : []).catch(() => []),
                fetch("/api/users/recommended?limit=30")
                    .then(r => r.ok ? r.json() : []).catch(() => []),
            ]);
            
            const slicedTrends = trendsData.slice(0, 4);
            setTrends(slicedTrends);
            setLoading(false);
            sessionStorage.setItem('trends_cache', JSON.stringify({ data: slicedTrends, timestamp: Date.now() }));
            
            setRecommendedUsers(usersData);
            setUsersLoading(false);
            sessionStorage.setItem('recommended_users_cache', JSON.stringify({ data: usersData, timestamp: Date.now() }));
            
            // ウォレットは遅延取得（ログイン時のみ）
            if (user) {
                setTimeout(async () => {
                    try {
                        let walletRes = await fetch("/api/wallet", { headers: getAuthHeaders() });
                        
                        if (walletRes.status === 401) {
                            const refreshRes = await fetch("/api/auth/refresh", {
                                method: "POST",
                                credentials: "include",
                            });
                            if (refreshRes.ok) {
                                const refreshData = await refreshRes.json();
                                if (refreshData.accessToken) {
                                    localStorage.setItem("accessToken", refreshData.accessToken);
                                    walletRes = await fetch("/api/wallet", {
                                        headers: { "Authorization": `Bearer ${refreshData.accessToken}` },
                                    });
                                }
                            }
                        }
                        
                        if (walletRes.ok) {
                            const walletData = await walletRes.json();
                            if (walletData?.wallet) {
                                const balance = walletData.wallet.balance || 0;
                                setWalletBalance(balance);
                                sessionStorage.setItem('wallet_cache', JSON.stringify({ data: balance, timestamp: Date.now() }));
                            }
                        }
                    } catch {}
                }, 500);
            }
            
            // 広告は更に遅延（1秒後）
            setTimeout(() => {
                fetch("/api/ads").then(r => r.ok ? r.json() : []).then(setAds).catch(() => {});
            }, 1000);
        };

        // 50ms後にデータ取得開始（メインコンテンツ優先）
        const timer = setTimeout(fetchData, 50);
        return () => clearTimeout(timer);
    }, [user, getAuthHeaders]);

    useEffect(() => {
        const handleWalletUpdated = (event: Event) => {
            const balance = (event as CustomEvent<{ balance?: number }>).detail?.balance;
            if (typeof balance === 'number') {
                setWalletBalance(balance);
                sessionStorage.setItem('wallet_cache', JSON.stringify({ data: balance, timestamp: Date.now() }));
            }
        };
        window.addEventListener('wallet:updated', handleWalletUpdated);
        return () => window.removeEventListener('wallet:updated', handleWalletUpdated);
    }, []);

    return (
        <aside className="sticky top-0 h-screen w-[400px] min-w-[400px] flex-shrink-0 flex-col gap-4 border-l border-border px-4 py-2 hidden lg:flex overflow-y-auto no-scrollbar pb-20">
            {/* Search Bar */}
            <div className="sticky top-0 z-10 bg-[hsl(var(--background))] py-2">
                <form onSubmit={handleSearch} className="relative group">
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
                        <Search className="h-4 w-4 text-muted-foreground group-focus-within:text-primary" />
                    </div>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="検索"
                        className="w-full rounded-full bg-[hsl(var(--secondary))] py-3 pl-12 pr-4 text-sm outline-none border border-border focus:bg-[hsl(var(--background))] focus:border-primary focus:ring-1 focus:ring-primary placeholder:text-muted-foreground"
                    />
                </form>
            </div>

            {/* Wallet Balance */}
            {walletBalance !== null && (
                <Link href="/wallet" className="rounded-2xl border border-border bg-gradient-to-r from-yellow-600/20 to-orange-600/20 overflow-hidden flex-shrink-0 p-4 hover:from-yellow-600/30 hover:to-orange-600/30 transition-colors">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Coins className="h-6 w-6 text-yellow-500" />
                            <span className="font-bold">ヒカマコイン</span>
                        </div>
                        <span className="text-xl font-bold text-yellow-500">{walletBalance.toLocaleString()} HMC</span>
                    </div>
                </Link>
            )}

            {/* Trends Section */}
            <div className="rounded-2xl border border-border bg-background overflow-hidden flex-shrink-0">
                <Link href="/explore" className="block px-4 py-3 hover:bg-secondary/30 transition-colors">
                    <h2 className="text-xl font-extrabold">「いま」を見つけよう</h2>
                </Link>
                <div className="flex flex-col">
                    {loading && (
                        <div className="px-4 py-6 text-center text-muted-foreground text-sm">
                            読み込み中...
                        </div>
                    )}
                    {!loading && trends.length === 0 && (
                        <div className="px-4 py-6 text-center text-muted-foreground text-sm">
                            トレンドがありません
                        </div>
                    )}
                    {!loading && trends.length > 0 && trends.map((trend, index) => (
                        <Link 
                            key={`trend-${trend.id || index}`} 
                            href={`/search?q=${encodeURIComponent(trend.title)}`}
                            className="cursor-pointer px-4 py-3 hover:bg-secondary/30 transition-colors block"
                        >
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>{trend.category}</span>
                            </div>
                            <p className="mt-0.5 font-bold text-sm truncate">{trend.title.length > 20 ? `${trend.title.slice(0, 20)}...` : trend.title}</p>
                            {trend.posts && (
                                <p className="mt-0.5 text-xs text-muted-foreground">{trend.posts}</p>
                            )}
                        </Link>
                    ))}
                    <Link href="/explore" className="p-4 hover:bg-secondary/30 cursor-pointer transition-colors block">
                        <span className="text-primary text-sm">さらに表示</span>
                    </Link>
                </div>
            </div>

            {/* Who to Follow Section */}
            <div className="rounded-2xl border border-border bg-background overflow-hidden flex-shrink-0">
                <div className="flex items-center justify-between gap-2 px-4 py-3">
                    <h2 className="text-xl font-extrabold">おすすめユーザー</h2>
                    {!usersLoading && usersTotalPages > 1 && (
                        <div className="flex items-center gap-1">
                            <span className="mr-1 text-xs tabular-nums text-muted-foreground" aria-live="polite">
                                {usersSafePage + 1}/{usersTotalPages}
                            </span>
                            <button
                                type="button"
                                onClick={() => setUsersPage((p) => (p - 1 + usersTotalPages) % usersTotalPages)}
                                className="flex h-7 w-7 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                aria-label="前のおすすめユーザー"
                            >
                                <ChevronLeft className="h-4 w-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setUsersPage((p) => (p + 1) % usersTotalPages)}
                                className="flex h-7 w-7 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                aria-label="次のおすすめユーザー"
                            >
                                <ChevronRight className="h-4 w-4" />
                            </button>
                        </div>
                    )}
                </div>
                <div className="flex flex-col">
                    {usersLoading && (
                        <div className="px-4 py-6 text-center text-muted-foreground text-sm">
                            読み込み中...
                        </div>
                    )}
                    {!usersLoading && recommendedUsers.length === 0 && (
                        <div className="px-4 py-6 text-center text-muted-foreground text-sm">
                            ユーザーがいません
                        </div>
                    )}
                    {!usersLoading && visibleUsers.map((recUser) => (
                        <Link
                            key={recUser.id}
                            href={`/${recUser.username}`}
                            className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 cursor-pointer transition-colors"
                        >
                            <img
                                src={recUser.avatar_url || "/default-avatar.png"}
                                alt={recUser.display_name}
                                className="h-10 w-10 rounded-full bg-secondary object-cover"
                            />
                            <div className="flex flex-col min-w-0 flex-1">
                                <span className="font-bold truncate hover:underline flex items-center gap-1">
                                    {recUser.display_name}
                                    {recUser.is_verified === 1 && (
                                        <svg className="h-4 w-4 text-primary flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                                            <path d="M22.5 12.5c0-1.58-.875-2.95-2.148-3.6.154-.435.238-.905.238-1.4 0-2.21-1.71-3.998-3.818-3.998-.47 0-.92.084-1.336.25C14.818 2.415 13.51 1.5 12 1.5s-2.816.917-3.437 2.25c-.415-.165-.866-.25-1.336-.25-2.11 0-3.818 1.79-3.818 4 0 .494.083.964.237 1.4-1.272.65-2.147 2.018-2.147 3.6 0 1.495.782 2.798 1.942 3.486-.02.17-.032.34-.032.514 0 2.21 1.708 4 3.818 4 .47 0 .92-.086 1.335-.25.62 1.334 1.926 2.25 3.437 2.25 1.512 0 2.818-.916 3.437-2.25.415.163.865.248 1.336.248 2.11 0 3.818-1.79 3.818-4 0-.174-.012-.344-.033-.513 1.158-.687 1.943-1.99 1.943-3.484zm-6.616-3.334l-4.334 6.5c-.145.217-.382.334-.625.334-.143 0-.288-.04-.416-.126l-.115-.094-2.415-2.415c-.293-.293-.293-.768 0-1.06s.768-.294 1.06 0l1.77 1.767 3.825-5.74c.23-.345.696-.436 1.04-.207.346.23.44.696.21 1.04z" />
                                        </svg>
                                    )}
                                </span>
                                <span className="text-sm text-muted-foreground truncate">@{recUser.username}</span>
                            </div>
                            <button
                                type="button"
                                className="rounded-full bg-foreground px-4 py-1.5 text-sm font-bold text-background hover:bg-foreground/90 transition-colors"
                                onClick={async (e) => {
                                    e.preventDefault();
                                    const userId = localStorage.getItem("userId");
                                    if (!userId) {
                                        alert("ログインしてください");
                                        return;
                                    }
                                    try {
                                        const res = await fetch(`/api/users/${recUser.id}/follow`, {
                                            method: "POST",
                                            headers: authHeaders({ "Content-Type": "application/json" }),
                                            body: JSON.stringify({ followerId: parseInt(userId) }),
                                        });
                                        if (res.ok) {
                                            setRecommendedUsers(prev => prev.filter(u => u.id !== recUser.id));
                                        } else {
                                            const d = await res.json().catch(() => ({}));
                                            alert(d.error || "フォローに失敗しました");
                                        }
                                    } catch (err) {
                                        console.error("Follow error:", err);
                                        alert("フォローに失敗しました");
                                    }
                                }}
                            >
                                フォロー
                            </button>
                        </Link>
                    ))}
                    {!usersLoading && recommendedUsers.length > 0 && (
                        <button
                            type="button"
                            onClick={() => setUsersPage((p) => (p + 1) % usersTotalPages)}
                            className="p-4 text-left hover:bg-secondary/30 transition-colors"
                        >
                            <span className="text-primary text-sm">さらに表示</span>
                        </button>
                    )}
                </div>
            </div>

            {/* Ads Section */}
            {ads.length > 0 && (
                <div className="rounded-2xl border border-border bg-background overflow-hidden flex-shrink-0">
                    <div className="flex items-center justify-between px-4 py-3">
                        <h2 className="text-sm font-bold text-muted-foreground flex items-center gap-1">
                            <Megaphone className="h-4 w-4" />
                            広告
                        </h2>
                        <Link href="/wallet?tab=ads" className="text-xs text-primary hover:underline">
                            広告を出稿
                        </Link>
                    </div>
                    <div className="flex flex-col divide-y divide-border">
                        {ads.map((ad) => (
                            <div
                                key={ad.id}
                                className="px-4 py-3 hover:bg-secondary/30 transition-colors"
                            >
                                <div className="flex items-center gap-2 mb-2">
                                    <img
                                        src={ad.avatar_url || "/default-avatar.png"}
                                        alt={ad.display_name}
                                        className="h-6 w-6 rounded-full object-cover"
                                    />
                                    <span className="text-sm font-medium">{ad.display_name}</span>
                                    <span className="text-xs text-muted-foreground">@{ad.username}</span>
                                </div>
                                <p className="text-sm text-foreground whitespace-pre-wrap mb-2">{ad.content}</p>
                                {ad.image_url && (
                                    <img
                                        src={ad.image_url}
                                        alt=""
                                        className="rounded-lg mb-2 max-h-32 w-full object-cover"
                                    />
                                )}
                                {ad.link_url && (
                                    <a
                                        href={ad.link_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={async () => {
                                            try {
                                                await fetch(`/api/ads/${ad.id}/click`, { method: "POST" });
                                            } catch { /* ignore */ }
                                        }}
                                        className="flex items-center gap-1 text-xs text-primary hover:underline"
                                    >
                                        <ExternalLink className="h-3 w-3" />
                                        詳細を見る
                                    </a>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* App Download Banner */}
            <Link 
                href="/download" 
                className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4 hover:bg-primary/20 transition-colors flex-shrink-0"
            >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/20">
                    <Smartphone className="h-5 w-5 text-primary" />
                </div>
                <div className="flex-1">
                    <p className="font-bold text-sm">Sikotterアプリ</p>
                    <p className="text-xs text-muted-foreground">Android版をダウンロード</p>
                </div>
            </Link>

            {/* Footer Links */}
            {/* 右下の固定DMドロワーと重ならないよう下に余白を取る */}
            <nav className="flex flex-wrap gap-x-3 gap-y-1 px-4 pb-24 text-xs text-muted-foreground flex-shrink-0">
                <Link href="/terms" className="hover:underline">利用規約</Link>
                <Link href="/privacy" className="hover:underline">プライバシーポリシー</Link>
                <Link href="/cookies" className="hover:underline">Cookieのポリシー</Link>
                <Link href="/settings/accessibility" className="hover:underline">アクセシビリティ</Link>
                <Link href="/help" className="hover:underline">ヘルプセンター</Link>
                <Link href="/contact" className="hover:underline">お問い合わせ</Link>
                <span className="w-full mt-1">© 2025 HikakinMania SNS</span>
            </nav>

            {/* Floating Message Drawer（クライアントでのマウント後にのみ描画） */}
            {mounted && user && (
                <div className="fixed bottom-0 right-4 hidden w-[390px] lg:block z-50">
                    {dmOpen && (
                        <div className="flex max-h-[520px] flex-col overflow-hidden rounded-t-2xl border border-b-0 border-border bg-popover ring-1 ring-border/60 shadow-[0_0_25px_rgba(0,0,0,0.45)]">
                            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
                                <span className="text-sm font-bold">メッセージ</span>
                                <Link
                                    href="/messages"
                                    className="rounded-full px-2 py-1 text-xs font-bold text-primary hover:bg-secondary"
                                >
                                    すべて見る
                                </Link>
                            </div>
                            <div className="min-h-0 flex-1 overflow-y-auto">
                                {dmLoading && dmConversations.length === 0 ? (
                                    <div className="px-4 py-8 text-center text-sm text-muted-foreground">読み込み中…</div>
                                ) : dmConversations.length === 0 ? (
                                    <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                                        まだメッセージはありません
                                    </div>
                                ) : (
                                    dmConversations.map((conversation) => {
                                        const other = conversation.participants?.[0];
                                        const name = other?.display_name || other?.username || "グループ";
                                        return (
                                            <Link
                                                key={conversation.id}
                                                href={`/messages?c=${conversation.id}`}
                                                className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-secondary"
                                            >
                                                <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-full bg-muted">
                                                    {other?.avatar_url ? (
                                                        // eslint-disable-next-line @next/next/no-img-element
                                                        <img src={other.avatar_url} alt="" className="h-full w-full object-cover" />
                                                    ) : (
                                                        <div className="flex h-full w-full items-center justify-center text-sm font-bold text-muted-foreground">
                                                            {name.slice(0, 1)}
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-baseline justify-between gap-2">
                                                        <p className="truncate text-sm font-bold">{name}</p>
                                                        {conversation.unread_count > 0 && (
                                                            <span className="flex-shrink-0 rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">
                                                                {conversation.unread_count}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="truncate text-sm text-muted-foreground">
                                                        {conversation.last_message || "メッセージを送信しましょう"}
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
                        onClick={() => setDmOpen((prev) => !prev)}
                        aria-expanded={dmOpen}
                        aria-label="メッセージ一覧を開く"
                        className="flex w-full items-center justify-between rounded-t-2xl border border-border bg-popover px-4 py-3 shadow-[0_0_15px_rgba(0,0,0,0.25)] transition-colors hover:bg-secondary"
                    >
                        <span className="text-xl font-bold">メッセージ</span>
                        <span className="flex items-center gap-4">
                            <span className="relative">
                                <MailIcon className="h-5 w-5" />
                                {dmUnread > 0 && (
                                    <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none text-primary-foreground">
                                        {dmUnread > 99 ? "99+" : dmUnread}
                                    </span>
                                )}
                            </span>
                            <ChevronsUp className={`h-5 w-5 transition-transform ${dmOpen ? "rotate-180" : ""}`} />
                        </span>
                    </button>
                </div>
            )}
        </aside>
    );
}

function MailIcon(props: React.SVGProps<SVGSVGElement>) {
    return (
        <svg
            {...props}
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <rect width="20" height="16" x="2" y="4" rx="2" />
            <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        </svg>
    )
}

function ChevronsUp(props: React.SVGProps<SVGSVGElement>) {
    return (
        <svg
            {...props}
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <path d="m17 11-5-5-5 5" />
            <path d="m17 18-5-5-5 5" />
        </svg>
    )
}
