'use client';

import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/lib/context/AuthContext';
import { useRouter } from 'next/navigation';
import { Sidebar } from '@/components/layout/Sidebar';
import { RightSidebar } from '@/components/layout/RightSidebar';
import { MobileNav } from '@/components/layout/MobileNav';
import { MobileHeader } from '@/components/layout/MobileHeader';
import {
  WalletHeader,
  BalanceCard,
  WalletTabs,
  WalletTab,
  OverviewTab,
  HistoryTab,
  BetsTab,
  RankingTab,
  TransferTab,
  InviteTab,
  ShopContent,
  AdsContent,
} from './components';

interface Wallet {
  balance: number;
  total_earned: number;
  total_spent: number;
}

interface Transaction {
  id: number;
  type: string;
  amount: number;
  balance_after: number;
  description: string;
  created_at: string;
}

interface RankingUser {
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string;
  balance: number;
}

interface Bet {
  id: number;
  post_id: number;
  amount: number;
  target_likes: number;
  multiplier: number;
  status: string;
  payout: number;
  post_content: string | null;
  post_likes: number | null;
  username: string | null;
}

export default function WalletPage() {
  const { user, isLoading: authLoading, getAuthHeaders, accessToken, refreshAccessToken } = useAuth();
  const router = useRouter();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [ranking, setRanking] = useState<RankingUser[]>([]);
  const [bets, setBets] = useState<Bet[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<WalletTab>('overview');

  // /wallet?tab=shop のような直リンク（旧 /shop・/ads からの誘導）を許可する
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    const allowed: WalletTab[] = ['overview', 'shop', 'ads', 'history', 'bets', 'ranking', 'transfer'];
    if (t && (allowed as string[]).includes(t)) setActiveTab(t as WalletTab);
  }, []);
  const [dailyBonusClaimed, setDailyBonusClaimed] = useState(false);
  const [dataFetched, setDataFetched] = useState(false);
  // 取得失敗の理由。null=まだ読み込み中/成功、文字列=エラー表示。
  // （以前は失敗しても「読み込み中...」のまま永久に止まって見えた）
  const [loadError, setLoadError] = useState<string | null>(null);

  // 送金の再送で二重送金しないための冪等キー（同じ内容の再試行では再利用する）
  const pendingTransferKeyRef = useRef<string | null>(null);
  const pendingTransferSignatureRef = useRef<string | null>(null);

  useEffect(() => {
    // 未ログイン（セッション失効を含む）ならログインモーダル付きでランディングへ戻す。
    // ここを '/' だけにすると、何も起きずにトップへ飛ばされるだけで理由が分からない。
    if (!authLoading && !user) router.replace('/?modal=login');
  }, [user, authLoading, router]);

  useEffect(() => {
    // ユーザーがいて、まだデータを取得していない場合にフェッチ
    if (user && !dataFetched) {
      setDataFetched(true);
      fetchWallet();
      fetchTransactions();
      fetchRanking();
      fetchBets();
    }
  }, [user, dataFetched]);
  
  // accessTokenが更新されたら再フェッチ（初回ロード時にトークンが遅れて設定される場合）
  useEffect(() => {
    if (user && accessToken) {
      if (wallet === null) {
        fetchWallet();
      }
      if (ranking.length === 0) {
        fetchRanking();
      }
    }
  }, [accessToken]);

  // ショップ購入・広告作成など子コンポーネントでの消費を上部の残高カードへ反映する
  useEffect(() => {
    const handleWalletUpdated = (e: Event) => {
      const next = (e as CustomEvent<{ balance?: number }>).detail?.balance;
      if (typeof next === "number") {
        setWallet((prev) => (prev ? { ...prev, balance: next } : prev));
      }
      // 総獲得・総消費も含めて正しい値に揃える（broadcast=false で再帰を防ぐ）
      void fetchWallet(false);
    };
    window.addEventListener("wallet:updated", handleWalletUpdated);
    return () => window.removeEventListener("wallet:updated", handleWalletUpdated);
  }, []);

  const fetchWallet = async (broadcast = true) => {
    setLoadError(null);
    try {
      let headers = getAuthHeaders();
      // アクセストークンが無いときは、まずリフレッシュしてから取りに行く
      if (!headers['Authorization']) {
        const refreshed = await refreshAccessToken();
        if (refreshed) headers = { ...headers, Authorization: `Bearer ${refreshed}` };
      }
      let res = await fetch('/api/wallet', { headers });
      if (res.status === 401) {
        // 401 はリフレッシュを1回だけ試して再送する（無限リトライはしない）
        const refreshed = await refreshAccessToken();
        if (refreshed) {
          headers = { ...getAuthHeaders(), Authorization: `Bearer ${refreshed}` };
          res = await fetch('/api/wallet', { headers });
        }
      }
      if (res.ok) {
        const data = await res.json();
        setWallet(data.wallet);
        if (broadcast) {
          window.dispatchEvent(new CustomEvent('wallet:updated', { detail: { balance: data.wallet?.balance ?? 0 } }));
        }
        setDailyBonusClaimed(data.dailyBonusClaimed || false);
        return;
      }
      if (res.status === 401) {
        setLoadError('ログインの有効期限が切れています。もう一度ログインしてください。');
        return;
      }
      setLoadError(`ウォレット情報を取得できませんでした（HTTP ${res.status}）。`);
    } catch (error) {
      console.error('Failed to fetch wallet:', error);
      setLoadError('通信エラーでウォレット情報を取得できませんでした。');
    } finally {
      setLoading(false);
    }
  };

  const fetchTransactions = async () => {
    try {
      const res = await fetch('/api/wallet?action=transactions', { headers: getAuthHeaders() });
      if (res.ok) setTransactions((await res.json()).transactions);
    } catch (error) {
      console.error('Failed to fetch transactions:', error);
    }
  };

  const fetchRanking = async (retryCount = 0) => {
    try {
      const headers = getAuthHeaders();
      console.log('fetchRanking called, retryCount:', retryCount, 'hasAuth:', !!headers['Authorization']);
      if (!headers['Authorization'] && retryCount < 3) {
        setTimeout(() => fetchRanking(retryCount + 1), 500);
        return;
      }
      const res = await fetch('/api/wallet?action=ranking&limit=10', { headers });
      const data = await res.json();
      console.log('Ranking API response:', res.status, data);
      if (res.ok) {
        setRanking(data.ranking || []);
      } else {
        console.error('Ranking API error:', data.error);
        // 認証エラーの場合、リトライ
        if (res.status === 401 && retryCount < 3) {
          setTimeout(() => fetchRanking(retryCount + 1), 1000);
        }
      }
    } catch (error) {
      console.error('Failed to fetch ranking:', error);
    }
  };

  const fetchBets = async () => {
    try {
      const res = await fetch('/api/wallet/bet', { headers: getAuthHeaders() });
      if (res.ok) setBets((await res.json()).bets || []);
    } catch (error) {
      console.error('Failed to fetch bets:', error);
    }
  };


  const retryLoad = () => {
    setLoading(true);
    setLoadError(null);
    fetchWallet();
    fetchTransactions();
    fetchRanking();
    fetchBets();
  };

  const claimDailyBonus = async () => {
    try {
      const res = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ action: 'daily_bonus' }),
      });
      const data = await res.json();
      if (res.ok) {
        setDailyBonusClaimed(true);
        fetchWallet();
        fetchTransactions();
        alert(`🎉 ${data.amount}ヒカマコインを獲得！（${data.streak}日連続）`);
      } else {
        alert(data.error);
      }
    } catch (error) {
      console.error('Failed to claim daily bonus:', error);
    }
  };

  const handleTransfer = async (username: string, amount: number, message: string): Promise<boolean> => {
    const signature = `${username}:${amount}:${message}`;
    if (pendingTransferSignatureRef.current !== signature || !pendingTransferKeyRef.current) {
      pendingTransferSignatureRef.current = signature;
      pendingTransferKeyRef.current = crypto.randomUUID();
    }
    const idempotencyKey = pendingTransferKeyRef.current;

    try {
      const res = await fetch('/api/wallet/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey, ...getAuthHeaders() },
        body: JSON.stringify({ receiverUsername: username, amount, message }),
      });
      const data = await res.json();
      pendingTransferKeyRef.current = null;
      pendingTransferSignatureRef.current = null;
      if (res.ok) {
        alert(data.message);
        fetchWallet();
        fetchTransactions();
        return true;
      }
      alert(data.error);
      return false;
    } catch (error) {
      console.error('Transfer failed:', error);
      return false;
    }
  };

  if (authLoading || loading) {
    return (
      <div className="container mx-auto flex min-h-screen max-w-7xl">
        <Sidebar />
        <main className="flex-1 min-w-0 border-x border-border min-h-screen flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </main>
        <RightSidebar />
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] pb-16 md:pb-0">
        <MobileHeader title="ヒカマコイン" />
        <WalletHeader />
        
        {wallet ? (
          <BalanceCard
            balance={wallet.balance}
            totalEarned={wallet.total_earned}
            totalSpent={wallet.total_spent}
            dailyBonusClaimed={dailyBonusClaimed}
            onClaimBonus={claimDailyBonus}
          />
        ) : loadError ? (
          <div className="p-4">
            <div className="rounded-2xl border border-border bg-secondary/40 p-6 text-center">
              <p className="text-sm text-foreground">{loadError}</p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={retryLoad}
                  className="rounded-full border border-border px-4 py-2 text-sm font-bold text-foreground hover:bg-secondary"
                >
                  再読み込み
                </button>
                <a
                  href="/?modal=login"
                  className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90"
                >
                  ログインし直す
                </a>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4">
            <div className="bg-secondary/50 rounded-2xl p-6 text-center text-muted-foreground">
              ウォレット情報を読み込み中...
            </div>
          </div>
        )}

        <WalletTabs activeTab={activeTab} onTabChange={setActiveTab} />

        {activeTab === 'shop' ? (
          <ShopContent />
        ) : activeTab === 'ads' ? (
          <AdsContent />
        ) : (
          <div className="p-4">
            {activeTab === 'overview' && (
              <>
                <OverviewTab />
                <div className="mt-6">
                  <InviteTab />
                </div>
              </>
            )}
            {activeTab === 'history' && <HistoryTab transactions={transactions} />}
            {activeTab === 'bets' && <BetsTab bets={bets} />}
            {activeTab === 'ranking' && <RankingTab ranking={ranking} />}
            {activeTab === 'transfer' && <TransferTab onTransfer={handleTransfer} />}
          </div>
        )}
      </main>
      <RightSidebar />
      <MobileNav />
    </div>
  );
}
