import { Database as SqlJsDatabase } from 'sql.js';

// ムセコイン経済システムテーブル
export function createEconomyTables(db: SqlJsDatabase) {
  // ウォレットテーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS wallets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      balance INTEGER DEFAULT 0,
      locked_balance INTEGER DEFAULT 0,
      total_earned INTEGER DEFAULT 0,
      total_spent INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // 取引履歴テーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      description TEXT,
      related_user_id INTEGER,
      related_post_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (related_user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (related_post_id) REFERENCES posts(id) ON DELETE SET NULL
    )
  `);

  // 送金テーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL,
      receiver_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      message TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // デイリーボーナステーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS daily_bonuses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      claimed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      claimed_date TEXT NOT NULL,
      streak INTEGER DEFAULT 1,
      amount INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(user_id, claimed_date)
    )
  `);

  // チップ（投稿への投げ銭）テーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS tips (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL,
      receiver_id INTEGER NOT NULL,
      post_id INTEGER,
      amount INTEGER NOT NULL,
      message TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE SET NULL
    )
  `);

  // 送金・チップの冪等キー（同じキーの再送を1回だけ実行する）
  db.run(`
    CREATE TABLE IF NOT EXISTS coin_transfer_idempotency (
      sender_id INTEGER NOT NULL,
      idempotency_key TEXT NOT NULL,
      kind TEXT NOT NULL,
      receiver_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      related_post_id INTEGER,
      message TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (sender_id, idempotency_key),
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  db.run("DELETE FROM coin_transfer_idempotency WHERE created_at < datetime('now', '-30 days')");

  // 汎用冪等キー（ショップ購入・広告出稿など）。結果JSONを保存して再送時にリプレイする。
  db.run(`
    CREATE TABLE IF NOT EXISTS idempotency_keys (
      user_id INTEGER NOT NULL,
      scope TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      request_hash TEXT NOT NULL,
      response_status INTEGER NOT NULL,
      response_json TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, scope, idempotency_key),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  try { db.run("DELETE FROM idempotency_keys WHERE created_at < datetime('now', '-30 days')"); } catch { /* ignore */ }

  // ベット（投稿への賭け）テーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS bets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      post_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      target_likes INTEGER NOT NULL,
      multiplier REAL NOT NULL DEFAULT 2.0,
      status TEXT DEFAULT 'active',
      payout INTEGER DEFAULT 0,
      expires_at DATETIME NOT NULL,
      settled_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )
  `);

  // 送金・チップ・ベット不可残高（自己発行分の複垢ファーミング封じ）。既存残高は全て送金可のまま。
  try { db.run("ALTER TABLE wallets ADD COLUMN locked_balance INTEGER DEFAULT 0"); } catch { /* 既存 */ }
  // 送金・チップ手数料（燃焼分）の記録列
  try { db.run("ALTER TABLE transfers ADD COLUMN fee INTEGER DEFAULT 0"); } catch { /* 既存 */ }
  try { db.run("ALTER TABLE tips ADD COLUMN fee INTEGER DEFAULT 0"); } catch { /* 既存 */ }

  // 既存のdaily_bonusesテーブルにclaimed_dateカラムを追加（マイグレーション）
  try {
    // カラムが存在するかチェック
    const tableInfo = db.exec("PRAGMA table_info(daily_bonuses)");
    const hasClaimedDate = tableInfo.length > 0 && 
      tableInfo[0].values.some((row: unknown[]) => row[1] === 'claimed_date');
    
    if (!hasClaimedDate) {
      // claimed_dateカラムを追加
      db.run("ALTER TABLE daily_bonuses ADD COLUMN claimed_date TEXT");
      
      // 既存レコードのclaimed_dateを設定（claimed_atから日付部分を抽出）
      db.run(`
        UPDATE daily_bonuses 
        SET claimed_date = date(claimed_at, '+9 hours')
        WHERE claimed_date IS NULL
      `);
      
      // ユニークインデックスを作成（重複がある場合は失敗するので、重複を先に削除）
      // 同じuser_idとclaimed_dateの組み合わせで最初のレコード以外を削除
      db.run(`
        DELETE FROM daily_bonuses 
        WHERE id NOT IN (
          SELECT MIN(id) FROM daily_bonuses GROUP BY user_id, claimed_date
        )
      `);
      
      // ユニークインデックスを作成
      db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_bonuses_user_date ON daily_bonuses(user_id, claimed_date)");
    }
  } catch { /* ignore - table might not exist yet */ }

  // インデックス作成
  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_wallets_user ON wallets(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_transactions_created ON transactions(created_at DESC)");
    db.run("CREATE INDEX IF NOT EXISTS idx_transfers_sender ON transfers(sender_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_transfers_receiver ON transfers(receiver_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_tips_receiver ON tips(receiver_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_daily_bonuses_user ON daily_bonuses(user_id)");
    db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_bonuses_user_date ON daily_bonuses(user_id, claimed_date)");
    db.run("CREATE INDEX IF NOT EXISTS idx_bets_user ON bets(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_bets_post ON bets(post_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_bets_status ON bets(status)");
  } catch { /* ignore */ }
}

// コイン報酬設定
export const COIN_REWARDS = {
  SIGNUP_BONUS: 30,        // 新規登録ボーナス
  DAILY_LOGIN: 10,          // デイリーログインボーナス
  DAILY_STREAK_BONUS: 5,    // 連続ログインボーナス（1日あたり追加）
  WEEKLY_STREAK_BONUS: 30,  // 7日連続ログインボーナス
  POST_CREATED: 5,          // 投稿作成
  FIRST_POST_OF_DAY: 10,    // 1日最初の投稿ボーナス
  RECEIVED_LIKE: 1,         // いいねを受け取った
  RECEIVED_RETWEET: 2,      // リツイートされた
  RECEIVED_COMMENT: 2,      // コメントを受け取った
  RECEIVED_FOLLOW: 3,       // フォローされた
  FOLLOW_USER: 1,           // 他のユーザーをフォロー
  PROFILE_COMPLETE: 20,     // プロフィール完成ボーナス
  FIRST_LIKE: 5,            // 初めていいねをもらった
  VIRAL_POST_10: 5,        // 10いいね達成
  VIRAL_POST_50: 15,        // 50いいね達成
  VIRAL_POST_100: 50,      // 100いいね達成
  POLL_VOTE: 1,             // 投票に参加
  POLL_CREATED: 3,          // 投票を作成
  BOOKMARK_POST: 1,         // ブックマーク追加
  SHARE_POST: 2,            // 投稿をシェア
  INVITE_BONUS: 30,         // 招待ボーナス
  MIN_TIP: 1,               // 最小チップ額
  MAX_TIP: 10000,           // 最大チップ額
  MIN_TRANSFER: 1,          // 最小送金額
  MAX_TRANSFER: 100000,     // 最大送金額
};

// 取引タイプ
export const TRANSACTION_TYPES = {
  SIGNUP_BONUS: 'signup_bonus',
  DAILY_BONUS: 'daily_bonus',
  WEEKLY_STREAK_BONUS: 'weekly_streak_bonus',
  POST_REWARD: 'post_reward',
  FIRST_POST_BONUS: 'first_post_bonus',
  LIKE_REWARD: 'like_reward',
  RETWEET_REWARD: 'retweet_reward',
  COMMENT_REWARD: 'comment_reward',
  FOLLOW_REWARD: 'follow_reward',
  FOLLOWING_REWARD: 'following_reward',
  PROFILE_COMPLETE: 'profile_complete',
  FIRST_LIKE_BONUS: 'first_like_bonus',
  VIRAL_POST_BONUS: 'viral_post_bonus',
  POLL_VOTE_REWARD: 'poll_vote_reward',
  POLL_CREATED_REWARD: 'poll_created_reward',
  BOOKMARK_REWARD: 'bookmark_reward',
  SHARE_REWARD: 'share_reward',
  INVITE_BONUS: 'invite_bonus',
  TIP_SENT: 'tip_sent',
  TIP_RECEIVED: 'tip_received',
  TRANSFER_SENT: 'transfer_sent',
  TRANSFER_RECEIVED: 'transfer_received',
  BET_PLACED: 'bet_placed',
  BET_WON: 'bet_won',
  BET_LOST: 'bet_lost',
  BET_REFUND: 'bet_refund',
  ADMIN_GRANT: 'admin_grant',  // 管理者からの付与
  ADMIN_CONFISCATE: 'admin_confiscate',  // 管理者による没収
};

// ベット設定
// インフレ対策（2026-12-15）: 倍率を下げ、現在いいね数が目標の50%以上の投稿には
// 賭けられない（終盤のほぼ必勝ベットによる新規発行を封じる）。
export const BET_CONFIG = {
  MIN_BET: 10,              // 最小ベット額
  MAX_BET: 1000,            // 最大ベット額
  DURATION_HOURS: 24,       // ベット期間（時間）
  MAX_PROGRESS_RATIO: 0.5,  // 現在いいね数 / 目標 がこれ以上ならベット不可
  TIERS: [
    { likes: 10, multiplier: 1.4 },   // 10いいねで1.4倍
    { likes: 50, multiplier: 1.8 },   // 50いいねで1.8倍
    { likes: 100, multiplier: 2.5 },  // 100いいねで2.5倍
    { likes: 500, multiplier: 4.0 },  // 500いいねで4倍
  ],
};

// 経済全体の設定（インフレ対策 2026-12-15）
export const ECONOMY_CONFIG = {
  // 送金・チップ手数料（%）。受取額から差し引いて燃焼する（切り捨て、20MSC未満は免除）
  TRANSFER_FEE_PERCENT: 15,
  TRANSFER_FEE_EXEMPT_BELOW: 20,
  // エンゲージメント受領報酬（いいね/リポスト/コメント/フォロー）の1日合計上限。
  // 人気層の発行だけを締め、軽・標準層（通常30未満）には影響しない（第3弾で40→30）。
  ENGAGEMENT_DAILY_CAP: 30,
  // 自己発行報酬（投稿/投票作成/初投稿/ブックマーク/投票参加/フォローした側等）の1日合計上限40
  SELF_ISSUANCE_DAILY_CAP: 40,
  // アカウント作成からこの日数が経つまで送金・チップ・ベット不可（複垢ファーミング封じ）
  TRANSFER_UNLOCK_DAYS: 7,
};


// 広告テーブル作成
export function createAdTables(db: SqlJsDatabase) {
  // 広告テーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS ads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      image_url TEXT,
      link_url TEXT,
      cost INTEGER NOT NULL,
      impressions INTEGER DEFAULT 0,
      clicks INTEGER DEFAULT 0,
      status TEXT DEFAULT 'active',
      starts_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      ends_at DATETIME NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // 広告クリックの水増し防止（同一ユーザー×同一広告×同一日は1回だけ数える）
  db.run(`
    CREATE TABLE IF NOT EXISTS ad_clicks (
      ad_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      clicked_date TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (ad_id, user_id, clicked_date)
    )
  `);

  // インデックス作成
  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_ads_user ON ads(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_ads_status ON ads(status)");
    db.run("CREATE INDEX IF NOT EXISTS idx_ads_ends ON ads(ends_at)");
  } catch { /* ignore */ }
}

// 広告設定
export const AD_CONFIG = {
  COST_PER_DAY: 150,        // 1日あたりのコスト
  MIN_DAYS: 1,              // 最小掲載日数
  MAX_DAYS: 30,             // 最大掲載日数
  MAX_CONTENT_LENGTH: 140,  // 広告文の最大文字数
};

// 広告取引タイプ
export const AD_TRANSACTION_TYPES = {
  AD_PURCHASE: 'ad_purchase',
};


// ショップ購入テーブル作成
export function createShopTables(db: SqlJsDatabase) {
  // サブスクリプションテーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      starts_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL,
      auto_renew INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // ギフト（ショップで買って他ユーザーへ贈る）テーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS shop_gifts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL,
      receiver_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      price INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  // 投稿ブースト期限
  try { db.run("ALTER TABLE posts ADD COLUMN boosted_until DATETIME"); } catch { /* ignore */ }

  // インデックス作成
  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_subscriptions_type ON subscriptions(type)");
    db.run("CREATE INDEX IF NOT EXISTS idx_subscriptions_expires ON subscriptions(expires_at)");
    db.run("CREATE INDEX IF NOT EXISTS idx_shop_gifts_receiver ON shop_gifts(receiver_id)");
  } catch { /* ignore */ }
}

// ショップ設定
// 価格設計（2026-12-15値上げ後）: 標準獲得は約70 MSC/日＝月約2,100 MSC。
// 月額系は認証600・装飾300前後・全部入りプレミアム1,300（月収の約60%）、
// 消費系はブースト100・ガチャ50（期待値35＝還元率70%）・ギフト30〜500。
// 購入でコインは消滅（シンク）し、再購入で期限が延長される。
export type ShopItemKind = 'subscription' | 'boost' | 'gacha' | 'gift' | 'consumable' | 'bundle' | 'poll_boost';
export interface ShopItem {
  id: string;
  name: string;
  description: string;
  price: number;
  duration_days: number; // 0 = 消費型（即時効果）
  kind: ShopItemKind;
  category: string;
  subscription_type?: string; // 期間違い商品が付与するサブスクリプション種別（省略時はid）
  grants?: string[]; // バンドル商品が付与するサブスクリプション種別一覧
  duration_label?: string; // 期間表示の上書き（永続など）
}
export const SHOP_CONFIG: Record<string, ShopItem> = {
  BLUE_BADGE: {
    id: 'blue_badge',
    name: '認証バッジ',
    description: '青いチェックマークがプロフィールと投稿に表示されます。再購入で期限が延長されます',
    price: 600,
    duration_days: 30,
    kind: 'subscription',
    category: 'バッジ・装飾',
  },
  NAME_COLOR_GOLD: {
    id: 'name_color_gold',
    name: 'ゴールド名前色',
    description: '表示名がゴールド色になります（投稿・プロフィール）。再購入で期限が延長されます',
    price: 300,
    duration_days: 30,
    kind: 'subscription',
    category: 'バッジ・装飾',
  },
  AVATAR_FRAME_RAINBOW: {
    id: 'avatar_frame_rainbow',
    name: 'レインボーアイコン枠',
    description: 'アイコンに虹色の枠が付きます（投稿・プロフィール）。再購入で期限が延長されます',
    price: 300,
    duration_days: 30,
    kind: 'subscription',
    category: 'バッジ・装飾',
  },
  PIN_SLOT_PLUS: {
    id: 'pin_slot_plus',
    name: 'ピン留め枠＋2',
    description: 'ピン留めできる投稿が1件から3件に増えます。再購入で期限が延長されます',
    price: 200,
    duration_days: 30,
    kind: 'subscription',
    category: '機能拡張',
  },
  SCHEDULED_SLOT_PLUS: {
    id: 'scheduled_slot_plus',
    name: '予約投稿枠拡張',
    description: '予約投稿の上限が10件から50件に増えます。再購入で期限が延長されます',
    price: 200,
    duration_days: 30,
    kind: 'subscription',
    category: '機能拡張',
  },
  HANDLE_FEE_DISCOUNT: {
    id: 'handle_fee_discount',
    name: 'ハンドル市場手数料割引',
    description: 'ハンドル売却時のプラットフォーム手数料が15%から半額になります。再購入で期限が延長されます',
    price: 400,
    duration_days: 30,
    kind: 'subscription',
    category: '機能拡張',
  },
  PREMIUM: {
    id: 'premium',
    name: 'musetterプレミアム',
    description: '認証バッジ・ゴールド名前色・レインボー枠・ピン留め枠＋2・予約枠拡張・手数料割引・メディア8件・長文投稿・アナリティクスPro・下書き枠拡張・投票選択肢拡張・グループDM拡張・プロフィール文拡張・リスト枠拡張・ブックマークフォルダ拡張・検索履歴拡張・リストメンバー拡張が全部入り（色違い・称号・テーマ・投稿カード・最大枠・プロフィールブーストは対象外）。再購入で期限が延長されます',
    price: 1300,
    duration_days: 30,
    kind: 'subscription',
    category: 'バッジ・装飾',
  },
  POST_BOOST_24H: {
    id: 'post_boost_24h',
    name: '投稿ブースト（24時間）',
    description: '自分の投稿1件（post_id指定）が24時間、タイムライン上部に優先表示されます。重ねがけで延長されます',
    price: 100,
    duration_days: 1,
    kind: 'boost',
    category: 'ブースト',
  },
  GACHA_BOX: {
    id: 'gacha_box',
    name: 'ムセボックス（ガチャ）',
    description: 'ランダムでMSCが当たります。確率: 10 MSC 60% / 40 MSC 25% / 80 MSC 10% / 200 MSC 4% / 300 MSC 1%（期待値35 MSC）',
    price: 50,
    duration_days: 0,
    kind: 'gacha',
    category: 'ガチャ',
  },
  GIFT_FLOWER: {
    id: 'gift_flower',
    name: 'ギフト：花束',
    description: '他のMuseに花束を贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます',
    price: 30,
    duration_days: 0,
    kind: 'gift',
    category: 'ギフト',
  },
  GIFT_CAKE: {
    id: 'gift_cake',
    name: 'ギフト：ケーキ',
    description: '他のMuseにケーキを贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます',
    price: 100,
    duration_days: 0,
    kind: 'gift',
    category: 'ギフト',
  },
  GIFT_CROWN: {
    id: 'gift_crown',
    name: 'ギフト：王冠',
    description: '他のMuseに王冠を贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます',
    price: 500,
    duration_days: 0,
    kind: 'gift',
    category: 'ギフト',
  },
  USERNAME_CHANGE_PASS: {
    id: 'username_change_pass',
    name: 'ユーザー名変更パス',
    description: 'ユーザー名変更の24時間3回制限を即時リセットします',
    price: 150,
    duration_days: 0,
    kind: 'consumable',
    category: '機能拡張',
  },
  // --- 2026-12-15 追加分 ---
  NAME_COLOR_BLUE: { id: 'name_color_blue', name: 'ブルー名前色', description: '表示名がブルー色になります（投稿・プロフィール）。名前色は最後に購入した色が表示されます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  NAME_COLOR_PINK: { id: 'name_color_pink', name: 'ピンク名前色', description: '表示名がピンク色になります（投稿・プロフィール）。名前色は最後に購入した色が表示されます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  NAME_COLOR_PURPLE: { id: 'name_color_purple', name: 'パープル名前色', description: '表示名が紫色になります（投稿・プロフィール）。名前色は最後に購入した色が表示されます。再購入で期限が延長されます', price: 250, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  AVATAR_FRAME_GOLD: { id: 'avatar_frame_gold', name: 'ゴールドアイコン枠', description: 'アイコンに金色の枠が付きます（投稿・プロフィール）。枠は最後に購入した種類が表示されます。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  AVATAR_FRAME_SAKURA: { id: 'avatar_frame_sakura', name: '桜アイコン枠', description: 'アイコンに桜色の枠が付きます（投稿・プロフィール）。枠は最後に購入した種類が表示されます。再購入で期限が延長されます', price: 250, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  AVATAR_FRAME_SNOW: { id: 'avatar_frame_snow', name: '雪アイコン枠', description: 'アイコンに雪色の枠が付きます（投稿・プロフィール）。枠は最後に購入した種類が表示されます。再購入で期限が延長されます', price: 250, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  PROFILE_THEME_SUNSET: { id: 'profile_theme_sunset', name: 'プロフィールテーマ：夕焼け', description: 'プロフィールのヘッダー背景が夕焼けグラデーションになります。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  PROFILE_THEME_OCEAN: { id: 'profile_theme_ocean', name: 'プロフィールテーマ：海', description: 'プロフィールのヘッダー背景が海色グラデーションになります。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  POST_CARD_GLOW: { id: 'post_card_glow', name: '投稿カード発光', description: '自分の投稿カードに光る枠が付きます（タイムライン）。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  BADGE_GOLD: { id: 'badge_gold', name: 'ゴールド認証バッジ', description: '金色のチェックマークがプロフィールと投稿に表示されます。バッジは最後に購入した色が表示されます。再購入で期限が延長されます', price: 1000, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  BADGE_GRAY: { id: 'badge_gray', name: 'グレー認証バッジ', description: '灰色のチェックマークがプロフィールと投稿に表示されます。バッジは最後に購入した色が表示されます。再購入で期限が延長されます', price: 500, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  TITLE_MUSE_MASTER: { id: 'title_muse_master', name: '称号：Museマスター', description: 'プロフィールと投稿に称号「Museマスター」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 750, duration_days: 30, kind: 'subscription', category: '称号' },
  TITLE_NIGHT_OWL: { id: 'title_night_owl', name: '称号：夜更かしMuse', description: 'プロフィールと投稿に称号「夜更かしMuse」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: '称号' },
  MEDIA_SLOT_PLUS: { id: 'media_slot_plus', name: 'メディア添付枠拡張', description: '投稿に添付できるメディアが4件から8件に増えます。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  LONG_POST_PLUS: { id: 'long_post_plus', name: '長文投稿', description: '投稿・引用・返信の文字数上限が1000文字に拡張されます（通常280文字）。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  ANALYTICS_PRO: { id: 'analytics_pro', name: 'アナリティクスPro', description: 'アカウントアナリティクスにCSV出力と時間帯別統計、トップ投稿50件が追加されます。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  PIN_SLOT_MAX: { id: 'pin_slot_max', name: 'ピン留め枠MAX', description: 'ピン留めできる投稿が5件まで増えます。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  SCHEDULED_SLOT_MAX: { id: 'scheduled_slot_max', name: '予約投稿枠MAX', description: '予約投稿の上限が100件に増えます。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  POST_BOOST_48H: { id: 'post_boost_48h', name: '投稿ブースト（48時間）', description: '自分の投稿1件（post_id指定）が48時間、タイムライン上部に優先表示されます。重ねがけで延長されます', price: 180, duration_days: 2, kind: 'boost', category: 'ブースト' },
  POST_BOOST_7D: { id: 'post_boost_7d', name: '投稿ブースト（7日間）', description: '自分の投稿1件（post_id指定）が7日間、タイムライン上部に優先表示されます。重ねがけで延長されます', price: 500, duration_days: 7, kind: 'boost', category: 'ブースト' },
  GACHA_BOX_PREMIUM: { id: 'gacha_box_premium', name: 'プレミアムムセボックス（ガチャ）', description: '高額ガチャ。確率: 45 MSC 50% / 130 MSC 30% / 260 MSC 15% / 700 MSC 4% / 1800 MSC 1%（期待値146.5 MSC）', price: 200, duration_days: 0, kind: 'gacha', category: 'ガチャ' },
  GIFT_COFFEE: { id: 'gift_coffee', name: 'ギフト：コーヒー', description: '他のMuseにコーヒーを贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます', price: 50, duration_days: 0, kind: 'gift', category: 'ギフト' },
  GIFT_STAR: { id: 'gift_star', name: 'ギフト：星', description: '他のMuseに星を贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます', price: 200, duration_days: 0, kind: 'gift', category: 'ギフト' },
  GIFT_DIAMOND: { id: 'gift_diamond', name: 'ギフト：ダイヤモンド', description: '他のMuseにダイヤモンドを贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます', price: 1200, duration_days: 0, kind: 'gift', category: 'ギフト' },
  PREMIUM_7D: { id: 'premium_7d', name: 'musetterプレミアム（7日間）', description: 'musetterプレミアムの7日版（認証・ゴールド名前色・レインボー枠・ピン+2・予約拡張・手数料割引・メディア8件・長文1000字・アナリティクスPro・下書き300件・投票8択・グループDM100人・bio1000字。色違い・称号・テーマ・MAX枠・profile_boostは対象外）。まず試したい人向け。再購入で期限が延長されます', price: 400, duration_days: 7, kind: 'subscription', category: 'バッジ・装飾', subscription_type: 'premium' },
  PREMIUM_90D: { id: 'premium_90d', name: 'musetterプレミアム（90日間）', description: 'musetterプレミアムの90日版（認証・ゴールド名前色・レインボー枠・ピン+2・予約拡張・手数料割引・メディア8件・長文1000字・アナリティクスPro・下書き300件・投票8択・グループDM100人・bio1000字。色違い・称号・テーマ・MAX枠・profile_boostは対象外。30日版×3より500 MSCお得）。再購入で期限が延長されます', price: 3400, duration_days: 90, kind: 'subscription', category: 'バッジ・装飾', subscription_type: 'premium' },
  BLUE_BADGE_90D: { id: 'blue_badge_90d', name: '認証バッジ（90日間）', description: '認証バッジの90日版（30日版×3より300 MSCお得）。再購入で期限が延長されます', price: 1500, duration_days: 90, kind: 'subscription', category: 'バッジ・装飾', subscription_type: 'blue_badge' },
  // --- 2026-12-15 追加分2（40→68商品） ---
  NAME_COLOR_RED: { id: 'name_color_red', name: 'レッド名前色', description: '表示名が赤色になります（投稿・プロフィール）。名前色は最後に購入した色が表示されます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  NAME_COLOR_GREEN: { id: 'name_color_green', name: 'グリーン名前色', description: '表示名が緑色になります（投稿・プロフィール）。名前色は最後に購入した色が表示されます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  NAME_COLOR_RAINBOW: { id: 'name_color_rainbow', name: 'レインボー名前色', description: '表示名が虹色グラデーションになります（投稿・プロフィール）。名前色は最後に購入した色が表示されます。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  AVATAR_FRAME_FLAME: { id: 'avatar_frame_flame', name: '炎アイコン枠', description: 'アイコンに炎色の光る枠が付きます（投稿・プロフィール）。枠は最後に購入した種類が表示されます。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  AVATAR_FRAME_STAR: { id: 'avatar_frame_star', name: '星アイコン枠', description: 'アイコンに星色（琥珀色）の枠が付きます（投稿・プロフィール）。枠は最後に購入した種類が表示されます。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  AVATAR_FRAME_HEART: { id: 'avatar_frame_heart', name: 'ハートアイコン枠', description: 'アイコンにハート色（ローズ色）の枠が付きます（投稿・プロフィール）。枠は最後に購入した種類が表示されます。再購入で期限が延長されます', price: 250, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  PROFILE_THEME_FOREST: { id: 'profile_theme_forest', name: 'プロフィールテーマ：森', description: 'プロフィールのヘッダー背景が森色グラデーションになります。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  PROFILE_THEME_GALAXY: { id: 'profile_theme_galaxy', name: 'プロフィールテーマ：銀河', description: 'プロフィールのヘッダー背景が銀河色グラデーションになります。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  POST_CARD_NEON: { id: 'post_card_neon', name: '投稿カード：ネオン', description: '自分の投稿カードにシアンのネオン枠が付きます（タイムライン）。再購入で期限が延長されます', price: 350, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  POST_CARD_SAKURA: { id: 'post_card_sakura', name: '投稿カード：桜', description: '自分の投稿カードに桜色の枠が付きます（タイムライン）。再購入で期限が延長されます', price: 250, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  TITLE_SUPPORTER: { id: 'title_supporter', name: '称号：サポーター', description: 'プロフィールと投稿に称号「サポーター」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 100, duration_days: 30, kind: 'subscription', category: '称号' },
  TITLE_EARLY_BIRD: { id: 'title_early_bird', name: '称号：早起きMuse', description: 'プロフィールと投稿に称号「早起きMuse」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: '称号' },
  TITLE_POSTING_KING: { id: 'title_posting_king', name: '称号：投稿王', description: 'プロフィールと投稿に称号「投稿王」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 1000, duration_days: 30, kind: 'subscription', category: '称号' },
  DRAFT_SLOT_PLUS: { id: 'draft_slot_plus', name: '下書き枠拡張', description: '下書きの上限が100件から300件に増えます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  POLL_SLOT_PLUS: { id: 'poll_slot_plus', name: '投票選択肢拡張', description: '投票の選択肢が4つから8つまで作れるようになります。再購入で期限が延長されます', price: 250, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  MEDIA_SLOT_MAX: { id: 'media_slot_max', name: 'メディア添付枠MAX', description: '投稿に添付できるメディアが12件まで増えます。再購入で期限が延長されます', price: 500, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  LONG_POST_MAX: { id: 'long_post_max', name: '長文投稿MAX', description: '投稿・引用・返信の文字数上限が2500文字に拡張されます（通常280文字）。再購入で期限が延長されます', price: 700, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  GROUP_DM_PLUS: { id: 'group_dm_plus', name: 'グループDM拡張', description: 'グループDMの参加上限が50人から100人に増えます（自分が作成・追加する場合）。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  BIO_PLUS: { id: 'bio_plus', name: 'プロフィール文拡張', description: 'プロフィール文（bio）の上限が1000文字に拡張されます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  PROFILE_BOOST: { id: 'profile_boost', name: 'プロフィールブースト（7日間）', description: '7日間、おすすめMuse一覧で優先表示されます。再購入で期限が延長されます', price: 300, duration_days: 7, kind: 'subscription', category: 'ブースト' },
  POLL_BOOST: { id: 'poll_boost', name: '投票ブースト', description: '自分の投票付き投稿1件（post_id指定）の投票期限を24時間延長し、24時間タイムライン上部に優先表示します', price: 80, duration_days: 1, kind: 'poll_boost', category: 'ブースト' },
  GACHA_BOX_MINI: { id: 'gacha_box_mini', name: 'ミニムセボックス（ガチャ）', description: '少額ガチャ。確率: 5 MSC 60% / 15 MSC 25% / 30 MSC 10% / 80 MSC 4% / 150 MSC 1%（期待値14.45 MSC）', price: 20, duration_days: 0, kind: 'gacha', category: 'ガチャ' },
  GIFT_ROCKET: { id: 'gift_rocket', name: 'ギフト：ロケット', description: '他のMuseにロケットを贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます', price: 300, duration_days: 0, kind: 'gift', category: 'ギフト' },
  GIFT_TROPHY: { id: 'gift_trophy', name: 'ギフト：トロフィー', description: '他のMuseにトロフィーを贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます', price: 800, duration_days: 0, kind: 'gift', category: 'ギフト' },
  BUNDLE_DECORATION: { id: 'bundle_decoration', name: '装飾セット', description: 'パープル名前色・桜アイコン枠・夕焼けテーマ・投稿カード発光・称号「夜更かしMuse」の30日セット（単品合計1,400 MSC）。再購入で期限が延長されます', price: 700, duration_days: 30, kind: 'bundle', category: 'セット', grants: ['name_color_purple', 'avatar_frame_sakura', 'profile_theme_sunset', 'post_card_glow', 'title_night_owl'] },
  BUNDLE_CREATOR: { id: 'bundle_creator', name: 'クリエイターセット', description: 'メディア8件・長文投稿・アナリティクスPro・予約枠拡張の30日セット（単品合計1,300 MSC）。再購入で期限が延長されます', price: 800, duration_days: 30, kind: 'bundle', category: 'セット', grants: ['media_slot_plus', 'long_post_plus', 'analytics_pro', 'scheduled_slot_plus'] },
  BLUE_BADGE_LIFETIME: { id: 'blue_badge_lifetime', name: '認証バッジ（永続）', description: '認証バッジが期限なしで付きます', price: 24000, duration_days: 36500, kind: 'subscription', category: 'バッジ・装飾', subscription_type: 'blue_badge', duration_label: '永続' },
  // --- 2026-12-15 追加分3（68→94商品） ---
  NAME_COLOR_ORANGE: { id: 'name_color_orange', name: 'オレンジ名前色', description: '表示名がオレンジ色になります（投稿・プロフィール）。名前色は最後に購入した色が表示されます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  NAME_COLOR_CYAN: { id: 'name_color_cyan', name: 'シアン名前色', description: '表示名がシアン色になります（投稿・プロフィール）。名前色は最後に購入した色が表示されます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  NAME_COLOR_SUNSET: { id: 'name_color_sunset', name: '夕焼けグラデーション名前色', description: '表示名が夕焼けグラデーションになります（投稿・プロフィール）。名前色は最後に購入した色が表示されます。再購入で期限が延長されます', price: 350, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  AVATAR_FRAME_ICE: { id: 'avatar_frame_ice', name: '氷アイコン枠', description: 'アイコンに氷色の光る枠が付きます（投稿・プロフィール）。枠は最後に購入した種類が表示されます。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  AVATAR_FRAME_MOON: { id: 'avatar_frame_moon', name: '月アイコン枠', description: 'アイコンに月色（薄紫）の枠が付きます（投稿・プロフィール）。枠は最後に購入した種類が表示されます。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  AVATAR_FRAME_LIGHTNING: { id: 'avatar_frame_lightning', name: '稲妻アイコン枠', description: 'アイコンに稲妻色の光る枠が付きます（投稿・プロフィール）。枠は最後に購入した種類が表示されます。再購入で期限が延長されます', price: 350, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  PROFILE_THEME_AURORA: { id: 'profile_theme_aurora', name: 'プロフィールテーマ：オーロラ', description: 'プロフィールのヘッダー背景がオーロラ色グラデーションになります。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  PROFILE_THEME_SAKURA: { id: 'profile_theme_sakura', name: 'プロフィールテーマ：桜', description: 'プロフィールのヘッダー背景が桜色グラデーションになります。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  POST_CARD_GOLD: { id: 'post_card_gold', name: '投稿カード：ゴールド', description: '自分の投稿カードに金色の枠が付きます（タイムライン）。再購入で期限が延長されます', price: 350, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  POST_CARD_OCEAN: { id: 'post_card_ocean', name: '投稿カード：海', description: '自分の投稿カードに海色の枠が付きます（タイムライン）。再購入で期限が延長されます', price: 250, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  TITLE_EXPLORER: { id: 'title_explorer', name: '称号：探検家Muse', description: 'プロフィールと投稿に称号「探検家Muse」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: '称号' },
  TITLE_CREATOR: { id: 'title_creator', name: '称号：クリエイター', description: 'プロフィールと投稿に称号「クリエイター」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'subscription', category: '称号' },
  TITLE_LEGEND: { id: 'title_legend', name: '称号：レジェンド', description: 'プロフィールと投稿に称号「レジェンド」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 1300, duration_days: 30, kind: 'subscription', category: '称号' },
  LIST_SLOT_PLUS: { id: 'list_slot_plus', name: 'リスト枠拡張', description: '作成できるリストの上限が100件から300件に増えます。再購入で期限が延長されます', price: 250, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  BOOKMARK_FOLDER_PLUS: { id: 'bookmark_folder_plus', name: 'ブックマークフォルダ拡張', description: 'ブックマークフォルダの上限が50件から200件に増えます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  SEARCH_HISTORY_PLUS: { id: 'search_history_plus', name: '検索履歴拡張', description: '保持される検索履歴が100件から500件に増えます。再購入で期限が延長されます', price: 150, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  LIST_MEMBER_PLUS: { id: 'list_member_plus', name: 'リストメンバー拡張', description: '1リストのメンバー上限が500人から1000人に増えます（自分がオーナーの場合）。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  PROFILE_BOOST_30D: { id: 'profile_boost_30d', name: 'プロフィールブースト（30日間）', description: '30日間、おすすめMuse一覧で優先表示されます。再購入で期限が延長されます', price: 1300, duration_days: 30, kind: 'subscription', category: 'ブースト', subscription_type: 'profile_boost' },
  POST_BOOST_30D: { id: 'post_boost_30d', name: '投稿ブースト（30日間）', description: '自分の投稿1件（post_id指定）が30日間、タイムライン上部に優先表示されます。重ねがけで延長されます', price: 1800, duration_days: 30, kind: 'boost', category: 'ブースト' },
  GACHA_BOX_MEGA: { id: 'gacha_box_mega', name: 'メガムセボックス（ガチャ）', description: '最高額ガチャ。確率: 90 MSC 50% / 340 MSC 30% / 700 MSC 15% / 2200 MSC 4% / 4500 MSC 1%（期待値385 MSC）', price: 500, duration_days: 0, kind: 'gacha', category: 'ガチャ' },
  GIFT_BALLOON: { id: 'gift_balloon', name: 'ギフト：風船', description: '他のMuseに風船を贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます', price: 80, duration_days: 0, kind: 'gift', category: 'ギフト' },
  GIFT_GEM: { id: 'gift_gem', name: 'ギフト：宝石', description: '他のMuseに宝石を贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます', price: 2600, duration_days: 0, kind: 'gift', category: 'ギフト' },
  BADGE_GOLD_90D: { id: 'badge_gold_90d', name: 'ゴールド認証バッジ（90日間）', description: 'ゴールド認証バッジの90日版（30日版×3より500 MSCお得）。再購入で期限が延長されます', price: 2500, duration_days: 90, kind: 'subscription', category: 'バッジ・装飾', subscription_type: 'badge_gold' },
  PREMIUM_180D: { id: 'premium_180d', name: 'musetterプレミアム（180日間）', description: 'musetterプレミアムの180日版（30日版×6より1,600 MSCお得）。再購入で期限が延長されます', price: 6200, duration_days: 180, kind: 'subscription', category: 'バッジ・装飾', subscription_type: 'premium' },
  BUNDLE_NIGHT: { id: 'bundle_night', name: '夜空セット', description: '銀河テーマ・月アイコン枠・投稿カード：ネオン・称号「夜更かしMuse」の30日セット（単品合計1,350 MSC）。再購入で期限が延長されます', price: 900, duration_days: 30, kind: 'bundle', category: 'セット', grants: ['profile_theme_galaxy', 'avatar_frame_moon', 'post_card_neon', 'title_night_owl'] },
  BUNDLE_ORGANIZER: { id: 'bundle_organizer', name: '整理セット', description: 'リスト枠拡張・ブックマークフォルダ拡張・検索履歴拡張・下書き枠拡張の30日セット（単品合計800 MSC）。再購入で期限が延長されます', price: 600, duration_days: 30, kind: 'bundle', category: 'セット', grants: ['list_slot_plus', 'bookmark_folder_plus', 'search_history_plus', 'draft_slot_plus'] },
  // --- 2026-12-15 追加分4（94→120商品） ---
  NAME_COLOR_TEAL: { id: 'name_color_teal', name: 'ティール名前色', description: '表示名がティール色になります（投稿・プロフィール）。名前色は最後に購入した色が表示されます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  NAME_COLOR_LIME: { id: 'name_color_lime', name: 'ライム名前色', description: '表示名がライム色になります（投稿・プロフィール）。名前色は最後に購入した色が表示されます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  NAME_COLOR_AURORA: { id: 'name_color_aurora', name: 'オーロラグラデーション名前色', description: '表示名がオーロラグラデーションになります（投稿・プロフィール）。名前色は最後に購入した色が表示されます。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  AVATAR_FRAME_WAVE: { id: 'avatar_frame_wave', name: '波アイコン枠', description: 'アイコンに波色（青）の光る枠が付きます（投稿・プロフィール）。枠は最後に購入した種類が表示されます。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  AVATAR_FRAME_LEAF: { id: 'avatar_frame_leaf', name: '葉アイコン枠', description: 'アイコンに葉色（緑）の枠が付きます（投稿・プロフィール）。枠は最後に購入した種類が表示されます。再購入で期限が延長されます', price: 250, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  AVATAR_FRAME_CROWN: { id: 'avatar_frame_crown', name: '王冠アイコン枠', description: 'アイコンに王冠色（金）の光る枠が付きます（投稿・プロフィール）。枠は最後に購入した種類が表示されます。再購入で期限が延長されます', price: 500, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  PROFILE_THEME_DESERT: { id: 'profile_theme_desert', name: 'プロフィールテーマ：砂漠', description: 'プロフィールのヘッダー背景が砂漠色グラデーションになります。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  PROFILE_THEME_SNOW: { id: 'profile_theme_snow', name: 'プロフィールテーマ：雪原', description: 'プロフィールのヘッダー背景が雪原色グラデーションになります。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  PROFILE_THEME_CITY: { id: 'profile_theme_city', name: 'プロフィールテーマ：夜の街', description: 'プロフィールのヘッダー背景が夜の街色グラデーションになります。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  POST_CARD_FOREST: { id: 'post_card_forest', name: '投稿カード：森', description: '自分の投稿カードに森色の枠が付きます（タイムライン）。再購入で期限が延長されます', price: 250, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  POST_CARD_FLAME: { id: 'post_card_flame', name: '投稿カード：炎', description: '自分の投稿カードに炎色の光る枠が付きます（タイムライン）。再購入で期限が延長されます', price: 350, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  BADGE_PURPLE: { id: 'badge_purple', name: 'パープル認証バッジ', description: '紫色のチェックマークがプロフィールと投稿に表示されます。バッジは最後に購入した色が表示されます。再購入で期限が延長されます', price: 750, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  TITLE_PHILOSOPHER: { id: 'title_philosopher', name: '称号：哲学者', description: 'プロフィールと投稿に称号「哲学者」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: '称号' },
  TITLE_MUSICIAN: { id: 'title_musician', name: '称号：音楽家', description: 'プロフィールと投稿に称号「音楽家」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: '称号' },
  TITLE_GUARDIAN: { id: 'title_guardian', name: '称号：守護者', description: 'プロフィールと投稿に称号「守護者」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 600, duration_days: 30, kind: 'subscription', category: '称号' },
  DRAFT_SLOT_MAX: { id: 'draft_slot_max', name: '下書き枠MAX', description: '下書きの上限が1000件に増えます。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  POLL_SLOT_MAX: { id: 'poll_slot_max', name: '投票選択肢MAX', description: '投票の選択肢が12つまで作れるようになります。再購入で期限が延長されます', price: 450, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  GROUP_DM_MAX: { id: 'group_dm_max', name: 'グループDM MAX', description: 'グループDMの参加上限が200人に増えます（自分が作成・追加する場合）。再購入で期限が延長されます', price: 500, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  BIO_MAX: { id: 'bio_max', name: 'プロフィール文MAX', description: 'プロフィール文（bio）の上限が2000文字に拡張されます。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  POST_BOOST_14D: { id: 'post_boost_14d', name: '投稿ブースト（14日間）', description: '自分の投稿1件（post_id指定）が14日間、タイムライン上部に優先表示されます。重ねがけで延長されます', price: 800, duration_days: 14, kind: 'boost', category: 'ブースト' },
  PROFILE_BOOST_90D: { id: 'profile_boost_90d', name: 'プロフィールブースト（90日間）', description: '90日間、おすすめMuse一覧で優先表示されます。再購入で期限が延長されます', price: 2900, duration_days: 90, kind: 'subscription', category: 'ブースト', subscription_type: 'profile_boost' },
  GACHA_BOX_ULTRA: { id: 'gacha_box_ultra', name: 'ウルトラムセボックス（ガチャ）', description: '超高額ガチャ。確率: 180 MSC 50% / 680 MSC 30% / 1400 MSC 15% / 4400 MSC 4% / 9000 MSC 1%（期待値770 MSC）', price: 1000, duration_days: 0, kind: 'gacha', category: 'ガチャ' },
  GIFT_BOOK: { id: 'gift_book', name: 'ギフト：本', description: '他のMuseに本を贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます', price: 60, duration_days: 0, kind: 'gift', category: 'ギフト' },
  GIFT_CASTLE: { id: 'gift_castle', name: 'ギフト：城', description: '他のMuseに城を贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます', price: 5500, duration_days: 0, kind: 'gift', category: 'ギフト' },
  PREMIUM_365D: { id: 'premium_365d', name: 'musetterプレミアム（365日間）', description: 'musetterプレミアムの365日版（30日版×12より600 MSCお得）。再購入で期限が延長されます', price: 15000, duration_days: 365, kind: 'subscription', category: 'バッジ・装飾', subscription_type: 'premium' },
  BUNDLE_OCEAN: { id: 'bundle_ocean', name: '海セット', description: 'シアン名前色・波アイコン枠・海テーマ・投稿カード：海・称号「探検家Muse」の30日セット（単品合計1,250 MSC）。再購入で期限が延長されます', price: 900, duration_days: 30, kind: 'bundle', category: 'セット', grants: ['name_color_cyan', 'avatar_frame_wave', 'profile_theme_ocean', 'post_card_ocean', 'title_explorer'] },
  PREMIUM_LIFETIME: { id: 'premium_lifetime', name: 'musetterプレミアム（永続）', description: 'musetterプレミアムの全部入りが期限なしで付きます（色違い・称号・テーマ・投稿カード・最大枠・プロフィールブーストは対象外）', price: 80000, duration_days: 36500, kind: 'subscription', category: 'バッジ・装飾', subscription_type: 'premium', duration_label: '永続' },
  // --- 2026-12-15 追加分5（120→148商品） ---
  NAME_COLOR_CORAL: { id: 'name_color_coral', name: 'コーラル名前色', description: '表示名がコーラル色になります（投稿・プロフィール）。名前色は最後に購入した色が表示されます。再購入で期限が延長されます', price: 200, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  AVATAR_FRAME_DIAMOND: { id: 'avatar_frame_diamond', name: 'ダイヤモンドアイコン枠', description: 'アイコンにダイヤモンド色の光る枠が付きます（投稿・プロフィール）。枠は最後に購入した種類が表示されます。再購入で期限が延長されます', price: 600, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  PROFILE_THEME_LAVENDER: { id: 'profile_theme_lavender', name: 'プロフィールテーマ：ラベンダー', description: 'プロフィールのヘッダー背景がラベンダー色グラデーションになります。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: 'バッジ・装飾' },
  TITLE_POET: { id: 'title_poet', name: '称号：詩人', description: 'プロフィールと投稿に称号「詩人」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 250, duration_days: 30, kind: 'subscription', category: '称号' },
  TITLE_ENGINEER: { id: 'title_engineer', name: '称号：エンジニア', description: 'プロフィールと投稿に称号「エンジニア」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 350, duration_days: 30, kind: 'subscription', category: '称号' },
  TITLE_DREAMER: { id: 'title_dreamer', name: '称号：夢追いMuse', description: 'プロフィールと投稿に称号「夢追いMuse」が表示されます。称号は最後に購入したものが表示されます。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: '称号' },
  LIST_SLOT_MAX: { id: 'list_slot_max', name: 'リスト枠MAX', description: '作成できるリストの上限が1000件に増えます。再購入で期限が延長されます', price: 450, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  BOOKMARK_FOLDER_MAX: { id: 'bookmark_folder_max', name: 'ブックマークフォルダMAX', description: 'ブックマークフォルダの上限が500件に増えます。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  SEARCH_HISTORY_MAX: { id: 'search_history_max', name: '検索履歴MAX', description: '保持される検索履歴が2000件に増えます。再購入で期限が延長されます', price: 300, duration_days: 30, kind: 'subscription', category: '機能拡張' },
  POST_BOOST_3D: { id: 'post_boost_3d', name: '投稿ブースト（3日間）', description: '自分の投稿1件（post_id指定）が3日間、タイムライン上部に優先表示されます。重ねがけで延長されます', price: 250, duration_days: 3, kind: 'boost', category: 'ブースト' },
  POST_BOOST_90D: { id: 'post_boost_90d', name: '投稿ブースト（90日間）', description: '自分の投稿1件（post_id指定）が90日間、タイムライン上部に優先表示されます。重ねがけで延長されます', price: 5000, duration_days: 90, kind: 'boost', category: 'ブースト' },
  POLL_BOOST_3D: { id: 'poll_boost_3d', name: '投票ブースト（3日間）', description: '自分の投票付き投稿1件（post_id指定）の投票期限を3日間延長し、3日間タイムライン上部に優先表示します', price: 200, duration_days: 3, kind: 'poll_boost', category: 'ブースト' },
  POLL_BOOST_7D: { id: 'poll_boost_7d', name: '投票ブースト（7日間）', description: '自分の投票付き投稿1件（post_id指定）の投票期限を7日間延長し、7日間タイムライン上部に優先表示します', price: 400, duration_days: 7, kind: 'poll_boost', category: 'ブースト' },
  PROFILE_BOOST_14D: { id: 'profile_boost_14d', name: 'プロフィールブースト（14日間）', description: '14日間、おすすめMuse一覧で優先表示されます。再購入で期限が延長されます', price: 550, duration_days: 14, kind: 'subscription', category: 'ブースト', subscription_type: 'profile_boost' },
  PROFILE_BOOST_180D: { id: 'profile_boost_180d', name: 'プロフィールブースト（180日間）', description: '180日間、おすすめMuse一覧で優先表示されます。再購入で期限が延長されます', price: 5800, duration_days: 180, kind: 'subscription', category: 'ブースト', subscription_type: 'profile_boost' },
  GACHA_BOX_TINY: { id: 'gacha_box_tiny', name: 'ちびムセボックス（ガチャ）', description: '最少額ガチャ。確率: 2 MSC 60% / 8 MSC 25% / 20 MSC 10% / 50 MSC 4% / 100 MSC 1%（期待値8.2 MSC）', price: 10, duration_days: 0, kind: 'gacha', category: 'ガチャ' },
  GACHA_BOX_SILVER: { id: 'gacha_box_silver', name: 'シルバームセボックス（ガチャ）', description: '中額ガチャ。確率: 20 MSC 50% / 60 MSC 30% / 140 MSC 15% / 500 MSC 4% / 1200 MSC 1%（期待値81 MSC）', price: 100, duration_days: 0, kind: 'gacha', category: 'ガチャ' },
  GACHA_BOX_GOLD: { id: 'gacha_box_gold', name: 'ゴールドムセボックス（ガチャ）', description: '高額ガチャ。確率: 50 MSC 50% / 170 MSC 30% / 420 MSC 15% / 1500 MSC 4% / 3000 MSC 1%（期待値229 MSC）', price: 300, duration_days: 0, kind: 'gacha', category: 'ガチャ' },
  GACHA_BOX_COSMIC: { id: 'gacha_box_cosmic', name: 'コズミックムセボックス（ガチャ）', description: '宇宙級ガチャ。確率: 360 MSC 50% / 1360 MSC 30% / 2800 MSC 15% / 8800 MSC 4% / 18000 MSC 1%（期待値1540 MSC）', price: 2000, duration_days: 0, kind: 'gacha', category: 'ガチャ' },
  GIFT_TEA: { id: 'gift_tea', name: 'ギフト：お茶', description: '他のMuseにお茶を贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます', price: 40, duration_days: 0, kind: 'gift', category: 'ギフト' },
  GIFT_PLANT: { id: 'gift_plant', name: 'ギフト：観葉植物', description: '他のMuseに観葉植物を贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます', price: 120, duration_days: 0, kind: 'gift', category: 'ギフト' },
  GIFT_MUSIC: { id: 'gift_music', name: 'ギフト：音楽', description: '他のMuseに音楽を贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます', price: 150, duration_days: 0, kind: 'gift', category: 'ギフト' },
  GIFT_MOON: { id: 'gift_moon', name: 'ギフト：月', description: '他のMuseに月を贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます', price: 600, duration_days: 0, kind: 'gift', category: 'ギフト' },
  BUNDLE_STARTER: { id: 'bundle_starter', name: 'スターターセット', description: 'ブルー名前色・桜アイコン枠・称号「サポーター」の30日セット（単品合計550 MSC）。再購入で期限が延長されます', price: 400, duration_days: 30, kind: 'bundle', category: 'セット', grants: ['name_color_blue', 'avatar_frame_sakura', 'title_supporter'] },
  BUNDLE_SPRING: { id: 'bundle_spring', name: '春セット', description: 'ピンク名前色・桜アイコン枠・桜テーマ・投稿カード：桜・称号「夢追いMuse」の30日セット（単品合計1,300 MSC）。再購入で期限が延長されます', price: 850, duration_days: 30, kind: 'bundle', category: 'セット', grants: ['name_color_pink', 'avatar_frame_sakura', 'profile_theme_sakura', 'post_card_sakura', 'title_dreamer'] },
  BUNDLE_WINTER: { id: 'bundle_winter', name: '冬セット', description: 'シアン名前色・雪アイコン枠・雪原テーマ・投稿カード：ネオン・称号「夜更かしMuse」の30日セット（単品合計1,400 MSC）。再購入で期限が延長されます', price: 900, duration_days: 30, kind: 'bundle', category: 'セット', grants: ['name_color_cyan', 'avatar_frame_snow', 'profile_theme_snow', 'post_card_neon', 'title_night_owl'] },
  BUNDLE_POWER: { id: 'bundle_power', name: 'パワーセット', description: 'メディアMAX・長文MAX・下書きMAX・投票選択肢MAXの30日セット（単品合計2,050 MSC）。再購入で期限が延長されます', price: 1400, duration_days: 30, kind: 'bundle', category: 'セット', grants: ['media_slot_max', 'long_post_max', 'draft_slot_max', 'poll_slot_max'] },
  BUNDLE_LEGEND: { id: 'bundle_legend', name: 'レジェンドセット', description: 'ゴールド認証バッジ・レインボー名前色・王冠アイコン枠・銀河テーマ・称号「レジェンド」の30日セット（単品合計3,600 MSC）。再購入で期限が延長されます', price: 3400, duration_days: 30, kind: 'bundle', category: 'セット', grants: ['badge_gold', 'name_color_rainbow', 'avatar_frame_crown', 'profile_theme_galaxy', 'title_legend'] },
};

// ガチャ抽選テーブル（確率%・払い戻しMSC）。期待値35 / 価格50 = 還元率70%
export const GACHA_TABLE = [
  { amount: 10, probability: 60 },
  { amount: 40, probability: 25 },
  { amount: 80, probability: 10 },
  { amount: 200, probability: 4 },
  { amount: 300, probability: 1 },
];

// プレミアムガチャ抽選テーブル。期待値146.5 / 価格200 = 還元率約73.3%
export const GACHA_TABLE_PREMIUM = [
  { amount: 45, probability: 50 },
  { amount: 130, probability: 30 },
  { amount: 260, probability: 15 },
  { amount: 700, probability: 4 },
  { amount: 1800, probability: 1 },
];

// ミニガチャ抽選テーブル。期待値14.45 / 価格20 = 還元率72.25%
export const GACHA_TABLE_MINI = [
  { amount: 5, probability: 60 },
  { amount: 15, probability: 25 },
  { amount: 30, probability: 10 },
  { amount: 80, probability: 4 },
  { amount: 150, probability: 1 },
];

// ウルトラガチャ抽選テーブル。期待値770 / 価格1000 = 還元率77%
export const GACHA_TABLE_ULTRA = [
  { amount: 180, probability: 50 },
  { amount: 680, probability: 30 },
  { amount: 1400, probability: 15 },
  { amount: 4400, probability: 4 },
  { amount: 9000, probability: 1 },
];

// メガガチャ抽選テーブル。期待値385 / 価格500 = 還元率77%
export const GACHA_TABLE_MEGA = [
  { amount: 90, probability: 50 },
  { amount: 340, probability: 30 },
  { amount: 700, probability: 15 },
  { amount: 2200, probability: 4 },
  { amount: 4500, probability: 1 },
];


// ちびガチャ抽選テーブル。期待値8.2 / 価格10 = 還元率82%
export const GACHA_TABLE_TINY = [
  { amount: 2, probability: 60 },
  { amount: 8, probability: 25 },
  { amount: 20, probability: 10 },
  { amount: 50, probability: 4 },
  { amount: 100, probability: 1 },
];

// シルバーガチャ抽選テーブル。期待値81 / 価格100 = 還元率81%
export const GACHA_TABLE_SILVER = [
  { amount: 20, probability: 50 },
  { amount: 60, probability: 30 },
  { amount: 140, probability: 15 },
  { amount: 500, probability: 4 },
  { amount: 1200, probability: 1 },
];

// ゴールドガチャ抽選テーブル。期待値229 / 価格300 = 還元率約76.3%
export const GACHA_TABLE_GOLD = [
  { amount: 50, probability: 50 },
  { amount: 170, probability: 30 },
  { amount: 420, probability: 15 },
  { amount: 1500, probability: 4 },
  { amount: 3000, probability: 1 },
];

// コズミックガチャ抽選テーブル。期待値1540 / 価格2000 = 還元率77%
export const GACHA_TABLE_COSMIC = [
  { amount: 360, probability: 50 },
  { amount: 1360, probability: 30 },
  { amount: 2800, probability: 15 },
  { amount: 8800, probability: 4 },
  { amount: 18000, probability: 1 },
];

// 枠の上限（通常 / 拡張時 / MAX時）
export const SLOT_LIMITS = {
  PIN: { base: 1, plus: 3, max: 5 },
  SCHEDULED: { base: 10, plus: 50, max: 100 },
  MEDIA: { base: 4, plus: 8, max: 12 },
  DRAFT: { base: 100, plus: 300, max: 1000 },
  POLL_OPTIONS: { base: 4, plus: 8, max: 12 },
  GROUP_DM: { base: 50, plus: 100, max: 200 },
  BIO: { base: 500, plus: 1000, max: 2000 },
  LIST: { base: 100, plus: 300, max: 1000 },
  BOOKMARK_FOLDER: { base: 50, plus: 200, max: 500 },
  SEARCH_HISTORY: { base: 100, plus: 500, max: 2000 },
  LIST_MEMBER: { base: 500, plus: 1000 },
};

// ショップ取引タイプ
export const SHOP_TRANSACTION_TYPES = {
  SUBSCRIPTION_PURCHASE: 'subscription_purchase',
  SUBSCRIPTION_RENEW: 'subscription_renew',
  HANDLE_PURCHASE: 'handle_purchase',
  HANDLE_SALE: 'handle_sale',
  HANDLE_FEE: 'handle_fee',
  POST_BOOST: 'post_boost',
  GACHA_PURCHASE: 'gacha_purchase',
  GACHA_PRIZE: 'gacha_prize',
  GIFT_SENT: 'gift_sent',
  USERNAME_PASS: 'username_change_pass',
};

// ハンドル売却テーブル作成
export function createHandleMarketTables(db: SqlJsDatabase) {
  // ハンドル出品テーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS handle_listings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      seller_id INTEGER NOT NULL,
      username TEXT NOT NULL UNIQUE,
      price INTEGER NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'active',
      buyer_id INTEGER,
      sold_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE SET NULL
    )
  `);

  // インデックス作成
  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_handle_listings_seller ON handle_listings(seller_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_handle_listings_status ON handle_listings(status)");
    db.run("CREATE INDEX IF NOT EXISTS idx_handle_listings_price ON handle_listings(price)");
    db.run("CREATE INDEX IF NOT EXISTS idx_handle_listings_username ON handle_listings(username)");
  } catch { /* ignore */ }
}

// ハンドル売却設定
export const HANDLE_MARKET_CONFIG = {
  MIN_PRICE: 100,           // 最小出品価格
  MAX_PRICE: 1000000,       // 最大出品価格
  PLATFORM_FEE_PERCENT: 15, // プラットフォーム手数料（%）
  MIN_ACCOUNT_AGE_DAYS: 7,  // 出品可能な最小アカウント年齢（日）
  MIN_USERNAME_LENGTH: 3,   // 最小ユーザー名長
  MAX_DESCRIPTION_LENGTH: 200, // 説明文の最大文字数
};
