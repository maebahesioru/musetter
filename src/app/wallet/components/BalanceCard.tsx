'use client';

import { useState } from 'react';

interface BalanceCardProps {
  balance: number;
  totalEarned: number;
  totalSpent: number;
  dailyBonusClaimed: boolean;
  onClaimBonus: () => Promise<void>;
}

export function BalanceCard({ balance, totalEarned, totalSpent, dailyBonusClaimed, onClaimBonus }: BalanceCardProps) {
  const [isClaiming, setIsClaiming] = useState(false);

  const handleClaimBonus = async () => {
    if (isClaiming || dailyBonusClaimed) return;
    setIsClaiming(true);
    try {
      await onClaimBonus();
    } finally {
      setIsClaiming(false);
    }
  };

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

      <button
        type="button"
        onClick={handleClaimBonus}
        disabled={dailyBonusClaimed || isClaiming}
        className="w-full mt-4 py-3 bg-yellow-500 hover:bg-yellow-600 disabled:bg-secondary disabled:text-muted-foreground text-black font-bold rounded-full transition"
      >
        {dailyBonusClaimed ? '✅ 本日のボーナス受取済み' : isClaiming ? '⏳ 処理中...' : '🎁 デイリーボーナスを受け取る'}
      </button>
    </div>
  );
}
