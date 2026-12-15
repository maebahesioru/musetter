'use client';

import { parseDbDate } from "@/lib/utils/date";

interface Transaction {
  id: number;
  type: string;
  amount: number;
  balance_after: number;
  description: string;
  created_at: string;
}

const TRANSACTION_LABELS: Record<string, string> = {
  signup_bonus: '🎁 新規登録ボーナス',
  daily_bonus: '📅 デイリーボーナス',
  weekly_streak_bonus: '🔥 週間連続ボーナス',
  post_reward: '📝 投稿報酬',
  first_post_bonus: '🌟 初投稿ボーナス',
  like_reward: '❤️ いいね報酬',
  retweet_reward: '🔄 リツイート報酬',
  comment_reward: '💬 コメント報酬',
  follow_reward: '👥 フォロー報酬',
  following_reward: '➕ フォロー報酬',
  profile_complete: '✨ プロフィール完成',
  first_like_bonus: '🎉 初いいねボーナス',
  viral_post_bonus: '🚀 バズ投稿ボーナス',
  poll_vote_reward: '🗳️ 投票参加報酬',
  poll_created_reward: '📊 投票作成報酬',
  bookmark_reward: '🔖 ブックマーク報酬',
  share_reward: '📢 シェア報酬',
  invite_bonus: '👋 招待ボーナス',
  tip_sent: '💸 チップ送信',
  tip_received: '💰 チップ受取',
  transfer_sent: '📤 送金',
  transfer_received: '📥 受取',
  bet_placed: '🎰 ベット',
  bet_won: '🎉 ベット勝利',
  bet_lost: '😢 ベット敗北',
  bet_refund: '↩️ ベット返金',
  admin_grant: '🛠️ 管理者付与',
  admin_confiscate: '🛠️ 管理者没収',
  ad_purchase: '📣 広告掲載',
};

interface HistoryTabProps {
  transactions: Transaction[];
}

export function HistoryTab({ transactions }: HistoryTabProps) {
  if (transactions.length === 0) {
    return <p className="text-muted-foreground text-center py-8">取引履歴がありません</p>;
  }

  return (
    <div className="space-y-2">
      {transactions.map((tx) => (
        <div key={tx.id} className="flex items-center justify-between p-3 bg-secondary/50 rounded-lg">
          <div>
            <p className="font-medium">{TRANSACTION_LABELS[tx.type] || tx.type}</p>
            <p className="text-sm text-muted-foreground">{tx.description}</p>
            <p className="text-xs text-muted-foreground">
              {parseDbDate(tx.created_at).toLocaleString('ja-JP')}
            </p>
          </div>
          <div className="text-right">
            <p className={`font-bold ${tx.amount > 0 ? 'text-green-500' : 'text-red-500'}`}>
              {tx.amount > 0 ? '+' : ''}{tx.amount} MSC
            </p>
            <p className="text-xs text-muted-foreground">残高: {tx.balance_after} MSC</p>
          </div>
        </div>
      ))}
    </div>
  );
}
