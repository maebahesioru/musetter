'use client';

import Link from 'next/link';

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

interface BetsTabProps {
  bets: Bet[];
}

export function BetsTab({ bets }: BetsTabProps) {
  if (bets.length === 0) {
    return <p className="text-muted-foreground text-center py-8">ベット履歴がありません</p>;
  }

  return (
    <div className="space-y-2">
      {bets.map((bet) => (
        <Link
          key={bet.id}
          href={`/post/${bet.post_id}`}
          className="block p-3 bg-secondary/50 rounded-lg hover:bg-secondary transition"
        >
          <div className="flex items-start justify-between">
            <div className="flex-1 min-w-0">
              <p className="text-sm text-muted-foreground">{bet.username ? "@" + bet.username : "（削除された投稿）"}</p>
              <p className="text-sm truncate">{bet.post_content ?? "（削除された投稿）"}</p>
              <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                <span>目標: {bet.target_likes}いいね</span>
                <span>•</span>
                <span>現在: {bet.post_likes ?? "―"}いいね</span>
                <span>•</span>
                <span>{bet.multiplier}倍</span>
              </div>
            </div>
            <div className="text-right ml-2">
              <p className={`font-bold ${
                bet.status === 'won' ? 'text-green-500' : 
                bet.status === 'lost' ? 'text-red-500' : 
                'text-yellow-500'
              }`}>
                {bet.status === 'won' ? `+${bet.payout}` : 
                 bet.status === 'lost' ? `-${bet.amount}` : 
                 `${bet.amount}`} HMC
              </p>
              <p className={`text-xs ${
                bet.status === 'won' ? 'text-green-500' : 
                bet.status === 'lost' ? 'text-red-500' : 
                bet.status === 'active' ? 'text-yellow-500' : 'text-muted-foreground'
              }`}>
                {bet.status === 'won' ? '🎉 勝利' : 
                 bet.status === 'lost' ? '😢 敗北' : 
                 bet.status === 'active' ? '⏳ 進行中' : '期限切れ'}
              </p>
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}
