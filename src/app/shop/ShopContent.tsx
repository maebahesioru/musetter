// ウォレット（ヒカマコイン）内のタブとして表示する中身。/shop はこのコンポーネントをレイアウト付きで包むだけ。
"use client";

import { useState, useEffect } from "react";
import { ArrowLeft, BadgeCheck, Coins, ShoppingBag, Calendar, Check, Tag, User, Search, SortAsc, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/context/AuthContext";
import { SHOP_CONFIG, HANDLE_MARKET_CONFIG } from "@/lib/db/schema-economy";
import { parseDbDate } from "@/lib/utils/date";
import { parseIntegerAmount } from "@/lib/amountInput";

interface Subscription {
  id: number;
  user_id: number;
  type: string;
  starts_at: string;
  expires_at: string;
  auto_renew: number;
}

interface HandleListing {
  id: number;
  seller_id: number;
  username: string;
  price: number;
  description: string | null;
  status: string;
  created_at: string;
  seller_username: string;
  seller_display_name: string;
  seller_avatar_url: string | null;
}

export function ShopContent() {
  const router = useRouter();
  const { user, getAuthHeaders } = useAuth();
  const [balance, setBalance] = useState(0);
  const [subscriptions, setSubscriptions] = useState<Record<string, Subscription>>({});
  const [loading, setLoading] = useState(true);
  const [purchasing, setPurchasing] = useState(false);
  const [activeTab, setActiveTab] = useState<'items' | 'handles'>('items');
  
  // ハンドル売却関連
  const [handleListings, setHandleListings] = useState<HandleListing[]>([]);
  const [myListings, setMyListings] = useState<HandleListing[]>([]);
  const [handleSearch, setHandleSearch] = useState('');
  const [handleSort, setHandleSort] = useState('newest');
  const [showSellModal, setShowSellModal] = useState(false);
  const [sellPrice, setSellPrice] = useState('');
  const [sellDescription, setSellDescription] = useState('');
  const [sellLoading, setSellLoading] = useState(false);

  useEffect(() => {
    fetchShopData();
    fetchHandleListings();
    fetchMyListings();
  }, []);

  useEffect(() => {
    fetchHandleListings();
  }, [handleSort]);

  const fetchShopData = async () => {
    try {
      let res = await fetch("/api/shop", {
        headers: getAuthHeaders(),
      });
      
      // 認証エラーの場合、トークンをリフレッシュして再試行
      if (res.status === 401) {
        const refreshRes = await fetch("/api/auth/refresh", {
          method: "POST",
          credentials: "include",
        });
        if (refreshRes.ok) {
          const refreshData = await refreshRes.json();
          if (refreshData.accessToken) {
            localStorage.setItem("accessToken", refreshData.accessToken);
          }
          // 再試行
          res = await fetch("/api/shop", {
            headers: {
              ...getAuthHeaders(),
              "Authorization": `Bearer ${refreshData.accessToken}`,
            },
          });
        }
      }
      
      if (res.ok) {
        const data = await res.json();
        const nextBalance = data.balance || 0;
        setBalance(nextBalance);
        setSubscriptions(data.subscriptions || {});
        // ウォレット上部の残高カードも即時更新する（このコンポーネントは独自に残高を保持している）
        window.dispatchEvent(new CustomEvent("wallet:updated", { detail: { balance: nextBalance } }));
      }
    } catch (error) {
      console.error("Failed to fetch shop data:", error);
    }
    setLoading(false);
  };

  const fetchHandleListings = async () => {
    try {
      const params = new URLSearchParams({ sort: handleSort });
      if (handleSearch) params.set('search', handleSearch);
      
      const res = await fetch(`/api/shop/handles?${params}`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setHandleListings(data.listings || []);
      }
    } catch (error) {
      console.error("Failed to fetch handle listings:", error);
    }
  };

  const fetchMyListings = async () => {
    try {
      const res = await fetch('/api/shop/handles?action=my_listings', {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setMyListings(data.listings || []);
      }
    } catch (error) {
      console.error("Failed to fetch my listings:", error);
    }
  };

  const requireLogin = () => {
    if (typeof window !== "undefined" && localStorage.getItem("userId")) return true;
    router.replace("/?modal=login");
    return false;
  };

  const handleSellHandle = async () => {
    if (!requireLogin()) return;
    const price = parseIntegerAmount(sellPrice);
    if (price === null || price < HANDLE_MARKET_CONFIG.MIN_PRICE || price > HANDLE_MARKET_CONFIG.MAX_PRICE) {
      alert(`価格は${HANDLE_MARKET_CONFIG.MIN_PRICE.toLocaleString()}〜${HANDLE_MARKET_CONFIG.MAX_PRICE.toLocaleString()}コインの整数で設定してください`);
      return;
    }

    if (!confirm(`ハンドル「@${user?.username}」を${price.toLocaleString()}コインで出品しますか？\n\n※購入されると、あなたのユーザー名は購入者の元のユーザー名に変更されます。`)) {
      return;
    }

    setSellLoading(true);
    try {
      const res = await fetch('/api/shop/handles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ price, description: sellDescription }),
      });

      const data = await res.json();
      if (res.ok) {
        alert(data.message);
        setShowSellModal(false);
        setSellPrice('');
        setSellDescription('');
        fetchMyListings();
        fetchHandleListings();
      } else {
        alert(data.error || '出品に失敗しました');
      }
    } catch {
      alert('エラーが発生しました');
    }
    setSellLoading(false);
  };

  const handleBuyHandle = async (listing: HandleListing) => {
    if (!requireLogin()) return;
    if (!confirm(`ハンドル「@${listing.username}」を${listing.price.toLocaleString()}コインで購入しますか？\n\n※購入すると、あなたのユーザー名が @${listing.username} に変更されます。\n※元のユーザー名は売り手に譲渡されます。`)) {
      return;
    }

    setPurchasing(true);
    try {
      const res = await fetch('/api/shop/handles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ action: 'buy', listingId: listing.id }),
      });

      const data = await res.json();
      if (res.ok) {
        alert(data.message);
        fetchShopData();
        fetchHandleListings();
        // ページをリロードしてユーザー情報を更新
        window.location.reload();
      } else {
        alert(data.error || '購入に失敗しました');
      }
    } catch {
      alert('エラーが発生しました');
    }
    setPurchasing(false);
  };

  const handleCancelListing = async (listingId: number) => {
    if (!confirm('出品を取り消しますか？')) return;

    try {
      const res = await fetch(`/api/shop/handles?id=${listingId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });

      const data = await res.json();
      if (res.ok) {
        alert(data.message);
        fetchMyListings();
        fetchHandleListings();
      } else {
        alert(data.error || '取り消しに失敗しました');
      }
    } catch {
      alert('エラーが発生しました');
    }
  };

  const handlePurchase = async (itemId: string) => {
    if (!requireLogin()) return;
    const item = SHOP_CONFIG.BLUE_BADGE;
    
    if (balance < item.price) {
      alert(`残高が不足しています（必要: ${item.price}コイン、残高: ${balance}コイン）`);
      return;
    }

    if (!confirm(`${item.price}コインを消費して${item.name}を購入しますか？\n有効期間: ${item.duration_days}日間`)) {
      return;
    }

    setPurchasing(true);
    try {
      const res = await fetch("/api/shop", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ itemId }),
      });

      const data = await res.json();
      if (res.ok) {
        alert(data.message);
        fetchShopData();
      } else {
        alert(data.error || "購入に失敗しました");
      }
    } catch {
      alert("エラーが発生しました");
    }
    setPurchasing(false);
  };

  const blueBadge = SHOP_CONFIG.BLUE_BADGE;
  const hasBlueBadge = !!subscriptions['blue_badge'];
  const blueBadgeExpiry = subscriptions['blue_badge']?.expires_at;

  return (
    <>

        {loading ? (
          <div className="flex justify-center py-8">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : (
          <div className="p-4">
            {/* タブ */}
            <div className="flex border-b border-border mb-4">
              <button
                type="button"
                onClick={() => setActiveTab('items')}
                className={`flex-1 py-3 text-center font-bold transition-colors ${
                  activeTab === 'items'
                    ? 'text-primary border-b-2 border-primary'
                    : 'text-muted-foreground hover:bg-secondary/50'
                }`}
              >
                <ShoppingBag className="h-4 w-4 inline mr-2" />
                アイテム
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('handles')}
                className={`flex-1 py-3 text-center font-bold transition-colors ${
                  activeTab === 'handles'
                    ? 'text-primary border-b-2 border-primary'
                    : 'text-muted-foreground hover:bg-secondary/50'
                }`}
              >
                <Tag className="h-4 w-4 inline mr-2" />
                ハンドル売買
              </button>
            </div>

            {activeTab === 'items' && (
              <>
            {/* 青バッジ */}
            <div className="rounded-2xl border border-border overflow-hidden">
              <div className="bg-gradient-to-r from-blue-600 to-blue-400 p-6 text-white">
                <div className="flex items-center gap-3 mb-2">
                  <BadgeCheck className="h-10 w-10" />
                  <div>
                    <h2 className="text-2xl font-bold">{blueBadge.name}</h2>
                    <p className="text-blue-100">{blueBadge.description}</p>
                  </div>
                </div>
              </div>
              
              <div className="p-4 bg-background">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <p className="text-2xl font-bold text-foreground">
                      {blueBadge.price.toLocaleString()} <span className="text-sm font-normal text-muted-foreground">コイン/月</span>
                    </p>
                    <p className="text-sm text-muted-foreground flex items-center gap-1">
                      <Calendar className="h-4 w-4" />
                      {blueBadge.duration_days}日間有効
                    </p>
                  </div>
                  
                  {hasBlueBadge ? (
                    <div className="text-right">
                      <div className="flex items-center gap-1 text-green-500 font-bold">
                        <Check className="h-5 w-5" />
                        購入済み
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {parseDbDate(blueBadgeExpiry).toLocaleDateString("ja-JP")}まで有効
                      </p>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handlePurchase('blue_badge')}
                      disabled={purchasing || balance < blueBadge.price}
                      className="px-6 py-3 rounded-full bg-[#1d9bf0] text-white font-bold hover:bg-[#1a8cd8] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      {purchasing ? "購入中..." : "購入する"}
                    </button>
                  )}
                </div>

                <div className="border-t border-border pt-4">
                  <h3 className="font-bold mb-3">特典</h3>
                  <ul className="space-y-3 text-sm">
                    <li className="flex items-start gap-3 p-2 rounded-lg bg-secondary/30">
                      <BadgeCheck className="h-5 w-5 text-[#1d9bf0] flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium text-foreground">認証バッジ</p>
                        <p className="text-muted-foreground">プロフィールと投稿に青いチェックマークが表示されます</p>
                      </div>
                    </li>
                    <li className="flex items-start gap-3 p-2 rounded-lg bg-secondary/30">
                      <svg className="h-5 w-5 text-[#1d9bf0] flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
                      </svg>
                      <div>
                        <p className="font-medium text-foreground">返信の優先表示</p>
                        <p className="text-muted-foreground">あなたの返信が他のユーザーより上位に表示されます</p>
                      </div>
                    </li>
                    <li className="flex items-start gap-3 p-2 rounded-lg bg-secondary/30">
                      <svg className="h-5 w-5 text-[#1d9bf0] flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                      </svg>
                      <div>
                        <p className="font-medium text-foreground">タイムラインでの露出向上</p>
                        <p className="text-muted-foreground">おすすめタブであなたの投稿が優先的に表示されます</p>
                      </div>
                    </li>
                    <li className="flex items-start gap-3 p-2 rounded-lg bg-secondary/30">
                      <svg className="h-5 w-5 text-[#1d9bf0] flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                      </svg>
                      <div>
                        <p className="font-medium text-foreground">おすすめユーザーに優先表示</p>
                        <p className="text-muted-foreground">他のユーザーの「おすすめユーザー」に表示されやすくなります</p>
                      </div>
                    </li>
                    <li className="flex items-start gap-3 p-2 rounded-lg bg-secondary/30">
                      <svg className="h-5 w-5 text-[#1d9bf0] flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                      </svg>
                      <div>
                        <p className="font-medium text-foreground">広告70%削減</p>
                        <p className="text-muted-foreground">表示される広告が大幅に減少します</p>
                      </div>
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            {/* コイン不足の場合 */}
            {!hasBlueBadge && balance < blueBadge.price && (
              <div className="mt-4 p-4 rounded-xl bg-destructive/10 border border-destructive/30 text-center">
                <p className="text-sm text-destructive mb-2">
                  残高が不足しています（あと{(blueBadge.price - balance).toLocaleString()}コイン必要）
                </p>
                <button
                  type="button"
                  onClick={() => router.push("/wallet")}
                  className="text-sm text-primary hover:underline"
                >
                  ウォレットでコインを確認 →
                </button>
              </div>
            )}
              </>
            )}

            {activeTab === 'handles' && (
              <div className="space-y-4">
                {/* ハンドル売却説明 */}
                <div className="p-4 rounded-xl bg-gradient-to-r from-purple-600/20 to-pink-600/20 border border-purple-600/30">
                  <h3 className="font-bold text-lg mb-2 flex items-center gap-2">
                    <Tag className="h-5 w-5 text-purple-500" />
                    ハンドル（ID）売買
                  </h3>
                  <p className="text-sm text-muted-foreground mb-2">
                    あなたのユーザー名（@{user?.username}）をヒカマコインで売却できます。
                    購入者はあなたのユーザー名を取得し、あなたは購入者の元のユーザー名を受け取ります。
                  </p>
                  <p className="text-xs text-muted-foreground">
                    ※手数料: {HANDLE_MARKET_CONFIG.PLATFORM_FEE_PERCENT}% / 最小価格: {HANDLE_MARKET_CONFIG.MIN_PRICE.toLocaleString()}コイン
                  </p>
                </div>

                {/* 自分の出品 */}
                {myListings.filter(l => l.status === 'active').length > 0 && (
                  <div className="p-4 rounded-xl border border-border bg-secondary/30">
                    <h4 className="font-bold mb-3">あなたの出品</h4>
                    {myListings.filter(l => l.status === 'active').map(listing => (
                      <div key={listing.id} className="flex items-center justify-between p-3 rounded-lg bg-background">
                        <div>
                          <p className="font-bold">@{listing.username}</p>
                          <p className="text-sm text-yellow-500">{listing.price.toLocaleString()} コイン</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCancelListing(listing.id)}
                          className="px-3 py-1 text-sm rounded-full border border-destructive text-destructive hover:bg-destructive/10"
                        >
                          取り消し
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* 出品ボタン */}
                {myListings.filter(l => l.status === 'active').length === 0 && (
                  <button
                    type="button"
                    onClick={() => { if (requireLogin()) setShowSellModal(true); }}
                    className="w-full py-3 rounded-full bg-gradient-to-r from-purple-600 to-pink-600 text-white font-bold hover:opacity-90 transition-opacity"
                  >
                    自分のハンドルを出品する
                  </button>
                )}

                {/* 検索・ソート */}
                <div className="flex gap-2">
                  <div className="flex-1 relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <input
                      type="text"
                      placeholder="ハンドルを検索..."
                      value={handleSearch}
                      onChange={(e) => setHandleSearch(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && fetchHandleListings()}
                      className="w-full pl-10 pr-4 py-2 rounded-full border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <select
                    value={handleSort}
                    onChange={(e) => setHandleSort(e.target.value)}
                    aria-label="並び替え"
                    className="px-4 py-2 rounded-full border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    <option value="newest">新着順</option>
                    <option value="oldest">古い順</option>
                    <option value="price_asc">価格が安い順</option>
                    <option value="price_desc">価格が高い順</option>
                  </select>
                </div>

                {/* 出品一覧 */}
                <div className="space-y-3">
                  {handleListings.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground">
                      出品中のハンドルはありません
                    </div>
                  ) : (
                    handleListings.map(listing => (
                      <div key={listing.id} className="p-4 rounded-xl border border-border hover:bg-secondary/30 transition-colors">
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center text-white font-bold text-lg">
                              @
                            </div>
                            <div>
                              <p className="font-bold text-lg">@{listing.username}</p>
                              {listing.description && (
                                <p className="text-sm text-muted-foreground mt-1">{listing.description}</p>
                              )}
                              <p className="text-xs text-muted-foreground mt-1">
                                出品者: @{listing.seller_username}
                              </p>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="text-xl font-bold text-yellow-500">
                              {listing.price.toLocaleString()}
                              <span className="text-sm font-normal ml-1">コイン</span>
                            </p>
                            {listing.seller_id !== user?.id && (
                              <button
                                type="button"
                                onClick={() => handleBuyHandle(listing)}
                                disabled={purchasing || balance < listing.price}
                                className="mt-2 px-4 py-2 rounded-full bg-primary text-primary-foreground font-bold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
                              >
                                {purchasing ? '処理中...' : '購入する'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 出品モーダル */}
        {showSellModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-2xl bg-background p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-bold">ハンドルを出品</h3>
                <button
                  type="button"
                  onClick={() => setShowSellModal(false)}
                  aria-label="閉じる"
                  className="p-2 rounded-full hover:bg-secondary"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-secondary/50 text-center">
                  <p className="text-sm text-muted-foreground">出品するハンドル</p>
                  <p className="text-2xl font-bold mt-1">@{user?.username}</p>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">
                    販売価格（コイン）
                  </label>
                  <input
                    type="number"
                    value={sellPrice}
                    onChange={(e) => setSellPrice(e.target.value)}
                    placeholder={`${HANDLE_MARKET_CONFIG.MIN_PRICE}〜${HANDLE_MARKET_CONFIG.MAX_PRICE.toLocaleString()}`}
                    min={HANDLE_MARKET_CONFIG.MIN_PRICE}
                    max={HANDLE_MARKET_CONFIG.MAX_PRICE}
                    step="1"
                    className="w-full px-4 py-3 rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    手数料{HANDLE_MARKET_CONFIG.PLATFORM_FEE_PERCENT}%を差し引いた金額を受け取ります
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">
                    説明（任意）
                  </label>
                  <textarea
                    value={sellDescription}
                    onChange={(e) => setSellDescription(e.target.value)}
                    placeholder="このハンドルの魅力をアピール..."
                    maxLength={HANDLE_MARKET_CONFIG.MAX_DESCRIPTION_LENGTH}
                    rows={3}
                    className="w-full px-4 py-3 rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                  />
                  <p className="text-xs text-muted-foreground text-right">
                    {sellDescription.length}/{HANDLE_MARKET_CONFIG.MAX_DESCRIPTION_LENGTH}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30">
                  <p className="text-sm text-yellow-600 dark:text-yellow-400">
                    ⚠️ 購入されると、あなたのユーザー名は購入者の元のユーザー名に変更されます。
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleSellHandle}
                  disabled={sellLoading || !sellPrice}
                  className="w-full py-3 rounded-full bg-gradient-to-r from-purple-600 to-pink-600 text-white font-bold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
                >
                  {sellLoading ? '出品中...' : '出品する'}
                </button>
              </div>
            </div>
          </div>
        )}
    </>
  );
}
