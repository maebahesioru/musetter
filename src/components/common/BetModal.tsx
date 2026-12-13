'use client';

import { useState, useEffect } from 'react';
import { X, TrendingUp, Target } from 'lucide-react';
import { useAuth } from '@/lib/context/AuthContext';
import { parseIntegerAmount } from '@/lib/amountInput';

interface BetModalProps {
  isOpen: boolean;
  onClose: () => void;
  postId: number;
  postAuthor: string;
  currentLikes: number;
}

interface BetTier {
  likes: number;
  multiplier: number;
}

export function BetModal({ isOpen, onClose, postId, postAuthor, currentLikes }: BetModalProps) {
  const { getAuthHeaders } = useAuth();
  const [amount, setAmount] = useState('100');
  const [selectedTier, setSelectedTier] = useState<BetTier | null>(null);
  const [tiers, setTiers] = useState<BetTier[]>([]);
  const [loading, setLoading] = useState(false);
  const [configLoading, setConfigLoading] = useState(true);

  useEffect(() => {
    if (isOpen) {
      fetchConfig();
    }
  }, [isOpen]);

  const fetchConfig = async () => {
    try {
      const res = await fetch('/api/wallet/bet?action=config', {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setTiers(data.config.TIERS);
        // 現在のいいね数より大きい最小のティアを選択
        const availableTiers = data.config.TIERS.filter((t: BetTier) => t.likes > currentLikes);
        if (availableTiers.length > 0) {
          setSelectedTier(availableTiers[0]);
        }
      }
    } catch (error) {
      console.error('Failed to fetch bet config:', error);
    } finally {
      setConfigLoading(false);
    }
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTier || !amount) return;

    const betAmount = parseIntegerAmount(amount);
    if (betAmount === null) {
      alert('金額は1以上の整数で入力してください');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/wallet/bet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          postId,
          amount: betAmount,
          targetLikes: selectedTier.likes,
          multiplier: selectedTier.multiplier,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        alert(`🎰 ${betAmount}HMCをベットしました！\n目標: ${selectedTier.likes}いいね\n成功時: ${Math.floor(betAmount * selectedTier.multiplier)}HMC獲得`);
        // ベットでコインが減るので、右サイドバー等の残高表示を即時更新する
        try {
          const walletRes = await fetch('/api/wallet', { headers: getAuthHeaders() });
          if (walletRes.ok) {
            const walletData = await walletRes.json();
            window.dispatchEvent(new CustomEvent('wallet:updated', { detail: { balance: walletData.wallet?.balance ?? 0 } }));
          }
        } catch { /* 残高表示の更新失敗はベット自体の成否に影響しない */ }
        onClose();
      } else {
        alert(data.error);
      }
    } catch (error) {
      console.error('Bet failed:', error);
      alert('ベットに失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const parsedAmount = parseIntegerAmount(amount);
  const potentialWin = selectedTier ? Math.floor((parsedAmount ?? 0) * selectedTier.multiplier) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div className="border border-border rounded-2xl w-full max-w-md mx-4 p-6 dropdown-menu" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <TrendingUp className="h-6 w-6 text-green-500" />
            バズ予想ベット
          </h2>
          <button type="button" onClick={onClose} className="p-2 hover:bg-secondary rounded-full" aria-label="閉じる">
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="text-muted-foreground mb-4">
          <span className="text-foreground font-semibold">@{postAuthor}</span> の投稿がバズると予想してベット！
        </p>

        <div className="bg-secondary/50 rounded-lg p-3 mb-4">
          <p className="text-sm text-muted-foreground">現在のいいね数</p>
          <p className="text-2xl font-bold">{currentLikes} ❤️</p>
        </div>

        {configLoading ? (
          <div className="text-center py-4">読み込み中...</div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm text-muted-foreground mb-2">目標いいね数を選択</label>
              <div className="grid grid-cols-2 gap-2">
                {tiers.map((tier) => {
                  const isDisabled = tier.likes <= currentLikes;
                  return (
                    <button
                      key={tier.likes}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => setSelectedTier(tier)}
                      className={`p-3 rounded-lg text-left transition ${
                        isDisabled
                          ? 'bg-secondary/30 text-muted-foreground cursor-not-allowed'
                          : selectedTier?.likes === tier.likes
                          ? 'bg-green-500 text-black'
                          : 'bg-secondary text-foreground hover:bg-secondary/80'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Target className="h-4 w-4" />
                        <span className="font-bold">{tier.likes}いいね</span>
                      </div>
                      <div className="text-sm mt-1">
                        {tier.multiplier}倍
                        {isDisabled && ' (達成済み)'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-sm text-muted-foreground mb-2">ベット額 (HMC)</label>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="100"
                min="10"
                max="1000"
                step="1"
                className="w-full p-3 bg-secondary border border-border rounded-lg focus:border-green-500 focus:outline-none"
              />
              <p className="text-xs text-muted-foreground mt-1">10〜1,000 HMC</p>
            </div>

            {selectedTier && (parsedAmount ?? 0) > 0 && (
              <div className="bg-green-500/20 border border-green-500/50 rounded-lg p-3">
                <p className="text-sm text-muted-foreground">成功時の獲得</p>
                <p className="text-2xl font-bold text-green-500">{potentialWin.toLocaleString()} HMC</p>
                <p className="text-xs text-muted-foreground">
                  24時間以内に{selectedTier.likes}いいね達成で{selectedTier.multiplier}倍！
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !selectedTier || !amount || (parsedAmount ?? 0) < 10}
              className="w-full py-3 bg-green-500 hover:bg-green-600 disabled:bg-secondary disabled:text-muted-foreground text-black font-bold rounded-full transition"
            >
              {loading ? 'ベット中...' : `${amount || 0} HMC をベットする`}
            </button>

            <p className="text-xs text-muted-foreground text-center">
              ※ 24時間以内に目標いいね数に達しない場合、ベット額は没収されます
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
