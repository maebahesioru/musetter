'use client';

// 金額は src/lib/db/schema-economy.ts の COIN_REWARDS / BET_CONFIG と一致させること。
// 定数を変えたらここも変える（表示だけが古くて実付与と食い違っていたため）。

const REWARD_SECTIONS = [
  {
    title: '📌 基本報酬',
    items: [
      { icon: '🎁', label: '新規登録', amount: '30 MSC' },
      { icon: '📅', label: 'デイリーログイン', amount: '10+ MSC' },
      { icon: '🔥', label: '7日連続ログイン', amount: '+30 MSC', highlight: true },
      { icon: '✨', label: 'プロフィール完成', amount: '20 MSC' },
    ],
  },
  {
    title: '📝 投稿報酬',
    items: [
      { icon: '📝', label: '投稿作成', amount: '5 MSC' },
      { icon: '🌟', label: '1日最初の投稿', amount: '+10 MSC' },
      { icon: '📊', label: '投票を作成', amount: '3 MSC' },
    ],
  },
  {
    title: '💬 エンゲージメント報酬',
    items: [
      { icon: '❤️', label: 'いいねを受け取る', amount: '1 MSC' },
      { icon: '🔄', label: 'リツイートされる', amount: '2 MSC' },
      { icon: '💬', label: 'コメントを受け取る', amount: '2 MSC' },
      { icon: '👥', label: 'フォローされる', amount: '3 MSC' },
      { icon: '➕', label: '他のユーザーをフォロー', amount: '1 MSC' },
      { icon: '🗳️', label: '投票に参加', amount: '1 MSC' },
      { icon: '🔖', label: 'ブックマーク追加', amount: '1 MSC' },
    ],
  },
  {
    title: '🚀 バズボーナス',
    items: [
      { icon: '🎉', label: '初めていいねをもらう', amount: '5 MSC' },
      { icon: '🔥', label: '10いいね達成', amount: '5 MSC' },
      { icon: '💥', label: '50いいね達成', amount: '15 MSC' },
      { icon: '🚀', label: '100いいね達成', amount: '50 MSC', highlight: true },
    ],
  },
];

export function OverviewTab() {
  return (
    <div className="space-y-4">
      <h2 className="font-bold text-lg">コインの獲得方法</h2>
      
      {REWARD_SECTIONS.map((section, sectionIndex) => (
        <div key={sectionIndex}>
          <h3 className="text-sm text-muted-foreground mb-2">{section.title}</h3>
          <div className="space-y-2">
            {section.items.map((item, i) => (
              <div key={i} className={`flex items-center justify-between p-3 rounded-lg ${
                item.highlight ? 'bg-orange-500/20 border border-orange-500/50' : 'bg-secondary/50'
              }`}>
                <span>{item.icon} {item.label}</span>
                <span className={`font-semibold ${item.highlight ? 'text-orange-500' : 'text-yellow-500'}`}>{item.amount}</span>
              </div>
            ))}
          </div>
        </div>
      ))}

      <div>
        <h3 className="text-sm text-muted-foreground mb-2">🎰 ベット</h3>
        <div className="space-y-2">
          <div className="flex items-center justify-between p-3 rounded-lg bg-green-500/20 border border-green-500/50">
            <span>🎰 ベット勝利</span>
            <span className="font-semibold text-green-500">1.4〜4倍</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-sm text-muted-foreground mb-2">🎁 その他</h3>
        <div className="space-y-2">
          {[
            { icon: '👋', label: '友達を招待', amount: '30 MSC' },
            { icon: '💰', label: 'チップを受け取る', amount: '任意' },
          ].map((item, i) => (
            <div key={i} className="flex items-center justify-between p-3 rounded-lg bg-secondary/50">
              <span>{item.icon} {item.label}</span>
              <span className="font-semibold text-yellow-500">{item.amount}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
