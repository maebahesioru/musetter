'use client';

const REWARD_SECTIONS = [
  {
    title: '📌 基本報酬',
    items: [
      { icon: '🎁', label: '新規登録', amount: '100 HMC' },
      { icon: '📅', label: 'デイリーログイン', amount: '10+ HMC' },
      { icon: '🔥', label: '7日連続ログイン', amount: '+50 HMC', highlight: true },
      { icon: '✨', label: 'プロフィール完成', amount: '20 HMC' },
    ],
  },
  {
    title: '📝 投稿報酬',
    items: [
      { icon: '📝', label: '投稿作成', amount: '5 HMC' },
      { icon: '🌟', label: '1日最初の投稿', amount: '+10 HMC' },
      { icon: '📊', label: '投票を作成', amount: '3 HMC' },
    ],
  },
  {
    title: '💬 エンゲージメント報酬',
    items: [
      { icon: '❤️', label: 'いいねを受け取る', amount: '1 HMC' },
      { icon: '🔄', label: 'リツイートされる', amount: '2 HMC' },
      { icon: '💬', label: 'コメントを受け取る', amount: '2 HMC' },
      { icon: '👥', label: 'フォローされる', amount: '3 HMC' },
      { icon: '➕', label: '他のユーザーをフォロー', amount: '1 HMC' },
      { icon: '🗳️', label: '投票に参加', amount: '1 HMC' },
      { icon: '🔖', label: 'ブックマーク追加', amount: '1 HMC' },
    ],
  },
  {
    title: '🚀 バズボーナス',
    items: [
      { icon: '🎉', label: '初めていいねをもらう', amount: '5 HMC' },
      { icon: '🔥', label: '10いいね達成', amount: '10 HMC' },
      { icon: '💥', label: '50いいね達成', amount: '30 HMC' },
      { icon: '🚀', label: '100いいね達成', amount: '100 HMC', highlight: true },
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
            <span className="font-semibold text-green-500">1.5〜5倍</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-sm text-muted-foreground mb-2">🎁 その他</h3>
        <div className="space-y-2">
          {[
            { icon: '👋', label: '友達を招待', amount: '50 HMC' },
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
