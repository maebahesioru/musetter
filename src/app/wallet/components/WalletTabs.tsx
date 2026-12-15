'use client';

export type WalletTab = 'overview' | 'shop' | 'ads' | 'history' | 'bets' | 'ranking' | 'transfer';

interface WalletTabsProps {
  activeTab: WalletTab;
  onTabChange: (tab: WalletTab) => void;
}

// ヒカマコインの入口はこの1ページに集約する（旧 /shop・/ads はここへ統合）。
// 招待は「稼ぐ手段」なので概要タブの中に置き、タブ本数は7に抑える。
const TABS: { id: WalletTab; label: string }[] = [
  { id: 'overview', label: '概要' },
  { id: 'shop', label: 'ショップ' },
  { id: 'ads', label: '広告' },
  { id: 'history', label: '履歴' },
  { id: 'bets', label: 'ベット' },
  { id: 'ranking', label: 'ランキング' },
  { id: 'transfer', label: '送金' },
];

export function WalletTabs({ activeTab, onTabChange }: WalletTabsProps) {
  return (
    <div className="flex border-b border-border overflow-x-auto">
      {TABS.map((tab) => (
        <button
          type="button"
          key={tab.id}
          onClick={() => onTabChange(tab.id)}
          className={`flex-1 min-w-fit whitespace-nowrap px-2 py-3 text-center text-[12px] font-medium transition sm:px-3 sm:text-sm ${
            activeTab === tab.id
              ? 'text-yellow-500 border-b-2 border-yellow-500'
              : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
