'use client';

interface BalanceCardProps {
  balance: number;
  totalEarned: number;
  totalSpent: number;
  dailyBonusClaimed: boolean;
  lockedBalance?: number;
}

export function BalanceCard({ balance, totalEarned, totalSpent, dailyBonusClaimed, lockedBalance = 0 }: BalanceCardProps) {

  return (
    <div className="p-4">
      <div className="bg-gradient-to-r from-yellow-600 to-orange-600 rounded-2xl p-6 text-white">
        <p className="text-sm opacity-80">現在の残高</p>
        <p className="text-4xl font-bold mt-1">
          {balance.toLocaleString()} <span className="text-lg">MSC</span>
        </p>
        <div className="flex gap-6 mt-4 text-sm">
          <div>
            <p className="opacity-80">総獲得</p>
            <p className="font-semibold">{totalEarned.toLocaleString()} MSC</p>
          </div>
          <div>
            <p className="opacity-80">送金可</p>
            <p className="font-semibold">{(balance - lockedBalance).toLocaleString()} MSC</p>
          </div>
          <div>
            <p className="opacity-80">総消費</p>
            <p className="font-semibold">{totalSpent.toLocaleString()} MSC</p>
          </div>
        </div>
      </div>

      {lockedBalance > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          うち {lockedBalance.toLocaleString()} MSC は登録・デイリー等の自己発行分で、送金・チップ・ベットには使えません（ショップ・広告では使用可）。
        </p>
      )}
      <div className="w-full mt-4 px-4 py-3 bg-secondary text-muted-foreground text-sm font-bold leading-snug rounded-2xl sm:rounded-full text-center">
        {dailyBonusClaimed ? '✅ 本日のボーナス受取済み' : '🎁 本日のデイリーボーナス未受取（受取はMuseがAPIから行います）'}
      </div>
    </div>
  );
}
