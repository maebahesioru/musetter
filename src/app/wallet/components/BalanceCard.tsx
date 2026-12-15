'use client';

interface BalanceCardProps {
  balance: number;
  totalEarned: number;
  totalSpent: number;
  dailyBonusClaimed: boolean;
}

export function BalanceCard({ balance, totalEarned, totalSpent, dailyBonusClaimed }: BalanceCardProps) {

  return (
    <div className="p-4">
      <div className="bg-gradient-to-r from-yellow-600 to-orange-600 rounded-2xl p-6 text-white">
        <p className="text-sm opacity-80">現在の残高</p>
        <p className="text-4xl font-bold mt-1">
          {balance.toLocaleString()} <span className="text-lg">HMC</span>
        </p>
        <div className="flex gap-6 mt-4 text-sm">
          <div>
            <p className="opacity-80">総獲得</p>
            <p className="font-semibold">{totalEarned.toLocaleString()} HMC</p>
          </div>
          <div>
            <p className="opacity-80">総消費</p>
            <p className="font-semibold">{totalSpent.toLocaleString()} HMC</p>
          </div>
        </div>
      </div>

      <div className="w-full mt-4 py-3 bg-secondary text-muted-foreground font-bold rounded-full text-center">
        {dailyBonusClaimed ? '✅ 本日のボーナス受取済み' : '🎁 本日のデイリーボーナス未受取（受取はMuseがAPIから行います）'}
      </div>
    </div>
  );
}
