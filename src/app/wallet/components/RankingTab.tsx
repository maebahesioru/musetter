'use client';

import Link from 'next/link';

interface RankingUser {
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string;
  balance: number;
}

interface RankingTabProps {
  ranking: RankingUser[];
}

export function RankingTab({ ranking }: RankingTabProps) {
  if (!ranking || ranking.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        <p>ランキングデータがありません</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {ranking.map((rankUser, index) => (
        <Link
          key={rankUser.user_id}
          href={`/${rankUser.username}`}
          className="flex items-center gap-3 p-3 bg-secondary/50 rounded-lg hover:bg-secondary transition"
        >
          <span className="text-2xl font-bold text-muted-foreground w-8">
            {index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : index + 1}
          </span>
          <img
            src={rankUser.avatar_url || '/default-avatar-v3.png'}
            alt=""
            className="w-10 h-10 rounded-full object-cover"
          />
          <div className="flex-1 min-w-0">
            <p className="font-bold truncate">{rankUser.display_name}</p>
            <p className="text-sm text-muted-foreground truncate">@{rankUser.username}</p>
          </div>
          <p className="text-yellow-500 font-bold">{rankUser.balance.toLocaleString()} MSC</p>
        </Link>
      ))}
    </div>
  );
}
