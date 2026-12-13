import { Database as SqlJsDatabase } from 'sql.js';

// ヒカマコイン経済システムテーブル
export function createEconomyTables(db: SqlJsDatabase) {
  // ウォレットテーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS wallets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      balance INTEGER DEFAULT 0,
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
  SIGNUP_BONUS: 100,        // 新規登録ボーナス
  DAILY_LOGIN: 10,          // デイリーログインボーナス
  DAILY_STREAK_BONUS: 5,    // 連続ログインボーナス（1日あたり追加）
  WEEKLY_STREAK_BONUS: 50,  // 7日連続ログインボーナス
  POST_CREATED: 5,          // 投稿作成
  FIRST_POST_OF_DAY: 10,    // 1日最初の投稿ボーナス
  RECEIVED_LIKE: 1,         // いいねを受け取った
  RECEIVED_RETWEET: 2,      // リツイートされた
  RECEIVED_COMMENT: 2,      // コメントを受け取った
  RECEIVED_FOLLOW: 3,       // フォローされた
  FOLLOW_USER: 1,           // 他のユーザーをフォロー
  PROFILE_COMPLETE: 20,     // プロフィール完成ボーナス
  FIRST_LIKE: 5,            // 初めていいねをもらった
  VIRAL_POST_10: 10,        // 10いいね達成
  VIRAL_POST_50: 30,        // 50いいね達成
  VIRAL_POST_100: 100,      // 100いいね達成
  POLL_VOTE: 1,             // 投票に参加
  POLL_CREATED: 3,          // 投票を作成
  BOOKMARK_POST: 1,         // ブックマーク追加
  SHARE_POST: 2,            // 投稿をシェア
  INVITE_BONUS: 50,         // 招待ボーナス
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
export const BET_CONFIG = {
  MIN_BET: 10,              // 最小ベット額
  MAX_BET: 1000,            // 最大ベット額
  DURATION_HOURS: 24,       // ベット期間（時間）
  TIERS: [
    { likes: 10, multiplier: 1.5 },   // 10いいねで1.5倍
    { likes: 50, multiplier: 2.0 },   // 50いいねで2倍
    { likes: 100, multiplier: 3.0 },  // 100いいねで3倍
    { likes: 500, multiplier: 5.0 },  // 500いいねで5倍
  ],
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

  // インデックス作成
  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_ads_user ON ads(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_ads_status ON ads(status)");
    db.run("CREATE INDEX IF NOT EXISTS idx_ads_ends ON ads(ends_at)");
  } catch { /* ignore */ }
}

// 広告設定
export const AD_CONFIG = {
  COST_PER_DAY: 100,        // 1日あたりのコスト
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

  // インデックス作成
  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_subscriptions_type ON subscriptions(type)");
    db.run("CREATE INDEX IF NOT EXISTS idx_subscriptions_expires ON subscriptions(expires_at)");
  } catch { /* ignore */ }
}

// ショップ設定
export const SHOP_CONFIG = {
  BLUE_BADGE: {
    id: 'blue_badge',
    name: '認証バッジ',
    description: '青いチェックマークがプロフィールに表示されます',
    price: 500, // 月額500コイン
    duration_days: 30,
  },
};

// ショップ取引タイプ
export const SHOP_TRANSACTION_TYPES = {
  SUBSCRIPTION_PURCHASE: 'subscription_purchase',
  SUBSCRIPTION_RENEW: 'subscription_renew',
  HANDLE_PURCHASE: 'handle_purchase',
  HANDLE_SALE: 'handle_sale',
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
  PLATFORM_FEE_PERCENT: 10, // プラットフォーム手数料（%）
  MIN_ACCOUNT_AGE_DAYS: 7,  // 出品可能な最小アカウント年齢（日）
  MIN_USERNAME_LENGTH: 3,   // 最小ユーザー名長
  MAX_DESCRIPTION_LENGTH: 200, // 説明文の最大文字数
};
