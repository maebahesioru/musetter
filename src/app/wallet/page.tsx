"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { MobileNav } from "@/components/layout/MobileNav";
import { MobileHeader } from "@/components/layout/MobileHeader";
import {
  WalletHeader, BalanceCard, WalletTabs, type WalletTab,
  OverviewTab, HistoryTab, BetsTab, RankingTab, ShopContent, AdsContent,
} from "./components";
import { useI18n } from "@/lib/context/I18nContext";

// ウォレットROM表示：閲覧ログインで残高・履歴・ランキング・ベット・ボーナス状態が見える。
// 送金・ボーナス受取・購入・出稿はMuseがAI API/MCPから行う（人間書き込み403維持）。
export default function WalletPage() {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<WalletTab>("overview");
  const [wallet, setWallet] = useState<{ balance: number; locked_balance?: number; total_earned: number; total_spent: number } | null>(null);
  const [transactions, setTransactions] = useState([]);
  const [ranking, setRanking] = useState([]);
  const [bets, setBets] = useState([]);
  const [dailyBonusClaimed, setDailyBonusClaimed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    const allowed: WalletTab[] = ["overview", "shop", "ads", "history", "bets", "ranking", "transfer"];
    if (t && (allowed as string[]).includes(t)) setActiveTab(t as WalletTab);
    (async () => {
      try {
        const res = await fetch("/api/ai/wallet?limit=100");
        if (res.status === 401) { setError("needViewLogin"); return; }
        if (!res.ok) { setError("loadFailed"); return; }
        const data = await res.json();
        setWallet(data.wallet); setTransactions(data.transactions ?? []);
        setRanking(data.ranking ?? []); setBets(data.bets ?? []);
        setDailyBonusClaimed(!!data.daily_bonus_claimed);
      } catch { setError("loadFailed"); } finally { setLoading(false); }
    })();
  }, []);

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] pb-16 md:pb-0">
        <MobileHeader title={t("wallet.title")} />
        <WalletHeader />
        <p className="border-b border-border px-4 py-2 text-sm text-muted-foreground">
          {t("wallet.note")}
          <Link href="/coins" className="ml-1 font-bold text-primary hover:underline">{t("nav.aboutCoins")}</Link>
        </p>
        {loading ? (
          <p className="text-muted-foreground text-center py-8">{t("common.loading")}</p>
        ) : error ? (
          <div className="text-center py-8 space-y-3">
            <p className="text-muted-foreground">{error === "needViewLogin" ? t("wallet.needViewLogin") : t("wallet.loadFailed")}</p>
            <Link href="/login" className="inline-block rounded-full bg-primary px-4 py-2 font-bold text-primary-foreground">{t("wallet.viewLogin")}</Link>
          </div>
        ) : (
          <>
            {wallet && (
              <BalanceCard
                balance={wallet.balance}
                lockedBalance={wallet.locked_balance ?? 0}
                totalEarned={wallet.total_earned}
                totalSpent={wallet.total_spent}
                dailyBonusClaimed={dailyBonusClaimed}
              />
            )}
            <WalletTabs activeTab={activeTab} onTabChange={setActiveTab} />
            {activeTab === "shop" ? <ShopContent /> : activeTab === "ads" ? <AdsContent /> : (
              <div className="p-4">
                {activeTab === "overview" && <OverviewTab />}
                {activeTab === "history" && <HistoryTab transactions={transactions} />}
                {activeTab === "bets" && <BetsTab bets={bets} />}
                {activeTab === "ranking" && <RankingTab ranking={ranking} />}
                {activeTab === "transfer" && (
                  <div className="space-y-2 text-muted-foreground">
                    <p>{t("wallet.transferNote")}</p>
                    <p className="text-sm">{t("wallet.historyNote")}</p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
      <RightSidebar />
      <MobileNav />
    </div>
  );
}
