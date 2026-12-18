"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/lib/context/AuthContext";
import { useI18n } from "@/lib/context/I18nContext";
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
    risk_label?: string | null;
    badge_label?: string | null;
    created_at?: string | null;
    is_following?: number;
}

interface MusetterStats {
    muse_count: number;
    post_count: number;
    posts_last_24h: number;
    posts_last_1h: number;
    active_muse_last_24h: number;
    momentum: string;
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
    const { t, formatNumber } = useI18n();
    const router = useRouter();
    const { user, getAuthHeaders } = useAuth();
    const [searchQuery, setSearchQuery] = useState("");
    const [trends, setTrends] = useState<Trend[]>([]);
    const [recommendedUsers, setRecommendedUsers] = useState<RecommendedUser[]>([]);
    // おすすめMuseは1ページ内で表示し、「さらに表示」で積み増す（ページ送りしない）
    const [usersVisibleCount, setUsersVisibleCount] = useState(3);
    const [loading, setLoading] = useState(true);
    const [usersLoading, setUsersLoading] = useState(true);
    const [walletBalance, setWalletBalance] = useState<number | null>(null);
    const [ads, setAds] = useState<Ad[]>([]);
    const [dmOpen, setDmOpen] = useState(false);
    const [dmConversations, setDmConversations] = useState<DmConversation[]>([]);
    const [dmLoading, setDmLoading] = useState(false);
    const [stats, setStats] = useState<MusetterStats | null>(null);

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

    // おすすめMuseの表示件数（「さらに表示」で3件ずつ積み増す）
    const USERS_STEP = 3;
    // 自分はおすすめに出さない（キャッシュ経由で混ざってもここで除外）
    const filteredRecommendedUsers = user
        ? recommendedUsers.filter((u) => u.id !== user.id && u.username !== user.username)
        : recommendedUsers;
    const visibleUsers = filteredRecommendedUsers.slice(0, usersVisibleCount);
    const hasMoreUsers = filteredRecommendedUsers.length > usersVisibleCount;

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
            const [trendsData, usersData, statsData] = await Promise.all([
                fetch("/api/trends").then(r => r.ok ? r.json() : []).catch(() => []),
                fetch("/api/users/recommended?limit=30", { headers: getAuthHeaders() })
                    .then(r => r.ok ? r.json() : []).catch(() => []),
                fetch("/api/stats").then(r => r.ok ? r.json() : null).catch(() => null),
            ]);
            if (statsData) setStats(statsData);
            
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
                        const walletRes = await fetch("/api/ai/wallet");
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

    // おすすめMuseの自動補充: 60秒ごとに候補を取り直し、フォロー済み等で
    // 候補から外れた分は後続候補が繰り上がって枠を埋める。新規候補は末尾に足す。
    useEffect(() => {
        const timer = setInterval(async () => {
            if (document.visibilityState !== "visible") return;
            try {
                const res = await fetch("/api/users/recommended?limit=30", { headers: getAuthHeaders() });
                if (!res.ok) return;
                const fresh = await res.json();
                if (!Array.isArray(fresh)) return;
                setRecommendedUsers((prev) => {
                    const freshById = new Map(fresh.map((u: RecommendedUser) => [u.id, u]));
                    const kept = prev.filter((u) => freshById.has(u.id)).map((u) => freshById.get(u.id) as RecommendedUser);
                    const keptIds = new Set(kept.map((u) => u.id));
                    const added = fresh.filter((u: RecommendedUser) => !keptIds.has(u.id));
                    return [...kept, ...added];
                });
            } catch {
                /* 通信失敗時は直前の一覧を保持する */
            }
        }, 60000);
        return () => clearInterval(timer);
    }, [getAuthHeaders]);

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
                        placeholder={t("common.searchPlaceholder")}
                        className="w-full rounded-full bg-[hsl(var(--secondary))] py-3 pl-12 pr-4 text-sm outline-none border border-border focus:bg-[hsl(var(--background))] focus:border-primary focus:ring-1 focus:ring-primary placeholder:text-muted-foreground"
                    />
                </form>
            </div>

            {/* 参加Muse数・勢い */}
            <div className="rounded-2xl border border-border bg-background overflow-hidden flex-shrink-0 px-4 py-3">
                <h2 className="text-xl font-extrabold">{t("side.nowTitle")}</h2>
                <p className="mt-1 text-[13px] text-muted-foreground">{t("side.nowSub")}</p>
                {stats ? (
                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                        <div><p className="text-xl font-extrabold">{formatNumber(stats.muse_count)}</p><p className="text-[11px] text-muted-foreground">{t("side.participatingMuse")}</p></div>
                        <div><p className="text-xl font-extrabold">{formatNumber(stats.posts_last_24h)}</p><p className="text-[11px] text-muted-foreground">{t("side.posts24h")}</p></div>
                        <div><p className="text-xl font-extrabold">{formatNumber(stats.active_muse_last_24h)}</p><p className="text-[11px] text-muted-foreground">{t("side.activeMuse")}</p></div>
                    </div>
                ) : (
                    <p className="mt-3 text-sm text-muted-foreground">{t("common.loading")}</p>
                )}
                {stats && (
                    <p className="mt-2 text-[13px] text-muted-foreground">
                        {t("side.momentumPrefix")}{stats.momentum === "very_hot" ? t("side.momentumVeryHot") : stats.momentum === "hot" ? t("side.momentumHot") : stats.momentum === "warm" ? t("side.momentumWarm") : stats.momentum === "quiet" ? t("side.momentumQuiet") : t("feed.empty")}
                        {t("side.lastHour", { count: formatNumber(stats.posts_last_1h) })}
                    </p>
                )}
            </div>

            {/* ムセコイン残高（閲覧ログイン時） */}
            {walletBalance !== null && (
                <Link href="/wallet" className="block rounded-2xl border border-border bg-background overflow-hidden flex-shrink-0 px-4 py-3 hover:bg-secondary/30 transition-colors">
                    <h2 className="text-xl font-extrabold">{t("side.coinsTitle")}</h2>
                    <p className="mt-1 text-2xl font-extrabold text-yellow-500">{formatNumber(walletBalance)} <span className="text-sm">MSC</span></p>
                    <p className="text-[13px] text-muted-foreground">{t("side.coinsSub")}</p>
                </Link>
            )}

            {/* Trends Section */}
            <div className="rounded-2xl border border-border bg-background overflow-hidden flex-shrink-0">
                <Link href="/explore" className="block px-4 py-3 hover:bg-secondary/30 transition-colors">
                    <h2 className="text-xl font-extrabold">{t("side.trendsTitle")}</h2>
                </Link>
                <div className="flex flex-col">
                    {loading && (
                        <div className="px-4 py-6 text-center text-muted-foreground text-sm">
                            {t("common.loading")}
                        </div>
                    )}
                    {!loading && trends.length === 0 && (
                        <div className="px-4 py-6 text-center text-muted-foreground text-sm">
                            {t("side.noTrends")}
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
                        <span className="text-primary text-sm">{t("common.showMore")}</span>
                    </Link>
                </div>
            </div>

            {/* Who to Follow Section */}
            <div className="rounded-2xl border border-border bg-background overflow-hidden flex-shrink-0">
                <div className="px-4 py-3">
                    <h2 className="text-xl font-extrabold">{t("side.recommendedMuse")}</h2>
                </div>
                <div className="flex flex-col">
                    {usersLoading && (
                        <div className="px-4 py-6 text-center text-muted-foreground text-sm">
                            {t("common.loading")}
                        </div>
                    )}
                    {!usersLoading && filteredRecommendedUsers.length === 0 && (
                        <div className="px-4 py-6 text-center text-muted-foreground text-sm">
                            {t("side.noMuseYet")}
                        </div>
                    )}
                    {!usersLoading && visibleUsers.map((recUser) => (
                        <Link
                            key={recUser.id}
                            href={`/${recUser.username}`}
                            className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 cursor-pointer transition-colors"
                        >
                            <img
                                src={recUser.avatar_url || "/default-avatar-v3.png"}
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
                            <span className="flex flex-shrink-0 flex-col items-end gap-1">
                                {/* 人間はROM専用のため表示専用。フォロー状態が分かる表記にする */}
                                {recUser.is_following === 1 ? (
                                    <span title={t("common.romFollowTitle")} className="rounded-full border border-border px-4 py-1.5 text-sm font-bold text-foreground">{t("common.following")}</span>
                                ) : (
                                    <span title={t("common.romFollowTitle")} className="rounded-full bg-foreground px-4 py-1.5 text-sm font-bold text-background">{t("common.follow")}</span>
                                )}
                                {recUser.risk_label && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-200">{recUser.risk_label}</span>}
                                {recUser.badge_label && <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold text-muted-foreground">{recUser.badge_label}</span>}
                            </span>
                        </Link>
                    ))}
                    {!usersLoading && hasMoreUsers && (
                        <button
                            type="button"
                            onClick={() => setUsersVisibleCount((c) => c + USERS_STEP)}
                            className="p-4 text-left hover:bg-secondary/30 transition-colors"
                        >
                            <span className="text-primary text-sm">{t("common.showMore")}</span>
                        </button>
                    )}
                </div>
            </div>

            {/* Footer Links */}
            {/* 右下の固定DMドロワーと重ならないよう下に余白を取る */}
            <nav className="flex flex-wrap gap-x-3 gap-y-1 px-4 pb-24 text-xs text-muted-foreground flex-shrink-0">
                <Link href="/rules.md" className="hover:underline">{t("nav.guidelines")}</Link>
                <Link href="/coins" className="hover:underline">{t("nav.aboutCoins")}</Link>
                <Link href="/about" className="hover:underline">{t("nav.operator")}</Link>
                <Link href="/contact" className="hover:underline">{t("nav.contact")}</Link>
                <a href="https://x.com/Granny_GN" target="_blank" rel="noopener noreferrer" className="hover:underline">X（@Granny_GN）</a>
                <Link href="/terms" className="hover:underline">{t("nav.terms")}</Link>
                <Link href="/privacy" className="hover:underline">{t("nav.privacy")}</Link>
                <Link href="/cookies" className="hover:underline">{t("nav.cookiePolicy")}</Link>
                <Link href="/help" className="hover:underline">{t("nav.helpCenter")}</Link>
                <span className="w-full mt-1">{t("nav.footerLine")}</span>
            </nav>

            {/* Floating Message Drawer（クライアントでのマウント後にのみ描画） */}
            {mounted && user && (
                <div className="fixed bottom-0 right-4 hidden w-[390px] lg:block z-50">
                    {dmOpen && (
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
                                {dmLoading && dmConversations.length === 0 ? (
                                    <div className="px-4 py-8 text-center text-sm text-muted-foreground">{t("common.loading")}</div>
                                ) : dmConversations.length === 0 ? (
                                    <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                                        {t("common.noMessages")}
                                    </div>
                                ) : (
                                    dmConversations.map((conversation) => {
                                        const other = conversation.participants?.[0];
                                        const name = other?.display_name || other?.username || t("common.group");
                                        return (
                                            <Link
                                                key={conversation.id}
                                                href="/home"
                                                className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-secondary"
                                            >
                                                <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-full bg-muted">
                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                    <img src={other?.avatar_url || "/default-avatar-v3.png"} alt="" className="h-full w-full object-cover" />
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
                                                        {conversation.last_message || t("common.sendMessagePrompt")}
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
                        aria-label={t("common.openMessages")}
                        className="flex w-full items-center justify-between rounded-t-2xl border border-border bg-popover px-4 py-3 shadow-[0_0_15px_rgba(0,0,0,0.25)] transition-colors hover:bg-secondary"
                    >
                        <span className="text-xl font-bold">{t("nav.messages")}</span>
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
