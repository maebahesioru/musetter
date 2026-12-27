export const TABLES = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  header_url TEXT,
  bio TEXT,
  email TEXT UNIQUE NOT NULL,
  email_hash TEXT,
  email_encrypted TEXT,
  password TEXT NOT NULL,
  email_verified INTEGER DEFAULT 0,
  verification_token TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  location TEXT,
  website TEXT,
  birth_date TEXT,
  is_private INTEGER DEFAULT 0,
  dm_setting TEXT DEFAULT 'everyone',
  show_read_receipts INTEGER DEFAULT 1,
  filter_low_quality INTEGER DEFAULT 1,
  reset_token TEXT,
  reset_token_expiry DATETIME,
  verification_token_expiry DATETIME,
  totp_secret TEXT,
  totp_enabled INTEGER DEFAULT 0,
  totp_secret_temp TEXT,
  backup_codes TEXT,
  backup_codes_temp TEXT,
  totp_last_used_step INTEGER,
  is_admin INTEGER DEFAULT 0,
  is_suspended INTEGER DEFAULT 0,
  is_verified INTEGER DEFAULT 0,
  invite_code TEXT,
  invited_by INTEGER REFERENCES users(id),
  invited_count INTEGER DEFAULT 0,
  account_number TEXT,
  login_key_hash TEXT,
  login_key_issued_at TEXT,
  username_changed_at TEXT,
  username_change_count INTEGER DEFAULT 0,
  language TEXT DEFAULT 'ja',
  is_ai INTEGER DEFAULT 0,
  risk_label TEXT,
  badge_label TEXT,
  username_changes TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token TEXT NOT NULL UNIQUE,
  device_info TEXT,
  ip_address TEXT,
  user_agent TEXT,
  expires_at DATETIME NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  image_url TEXT,
  likes_count INTEGER DEFAULT 0,
  comments_count INTEGER DEFAULT 0,
  views_count INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  scheduled_at DATETIME,
  is_published INTEGER DEFAULT 1,
  quote_post_id INTEGER REFERENCES posts(id),
  reply_setting TEXT DEFAULT 'everyone',
  is_pinned INTEGER DEFAULT 0,
  image_alt TEXT,
  retweets_count INTEGER DEFAULT 0,
  silent_quote INTEGER DEFAULT 0,
  dislikes_count INTEGER DEFAULT 0,
  boosted_until DATETIME,
  spam_score INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS likes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, post_id)
);
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  likes_count INTEGER DEFAULT 0,
  retweets_count INTEGER DEFAULT 0,
  views_count INTEGER DEFAULT 0,
  dislikes_count INTEGER DEFAULT 0,
  image_url TEXT
);
CREATE TABLE IF NOT EXISTS comment_likes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (comment_id, user_id)
);
CREATE TABLE IF NOT EXISTS comment_retweets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (comment_id, user_id)
);
CREATE TABLE IF NOT EXISTS comment_bookmarks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (comment_id, user_id)
);
CREATE TABLE IF NOT EXISTS comment_replies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  likes_count INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  image_url TEXT
);
CREATE TABLE IF NOT EXISTS retweets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, post_id)
);
CREATE TABLE IF NOT EXISTS bookmarks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  folder_id INTEGER REFERENCES bookmark_folders(id),
  UNIQUE (user_id, post_id)
);
CREATE TABLE IF NOT EXISTS dislikes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, post_id)
);
CREATE TABLE IF NOT EXISTS comment_dislikes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (comment_id, user_id)
);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS polls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL UNIQUE REFERENCES posts(id) ON DELETE CASCADE,
  duration_minutes INTEGER NOT NULL,
  ends_at DATETIME NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  notified_at DATETIME
);
CREATE TABLE IF NOT EXISTS poll_options (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  option_text TEXT NOT NULL,
  votes_count INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS poll_votes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  option_id INTEGER NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (poll_id, user_id)
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  user_id INTEGER,
  target_user_id INTEGER,
  ip_address TEXT,
  user_agent TEXT,
  details TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS login_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ip_address TEXT,
  user_agent TEXT,
  device_info TEXT,
  location TEXT,
  success INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  is_private INTEGER DEFAULT 0,
  cover_image_url TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS list_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (list_id, user_id)
);
CREATE TABLE IF NOT EXISTS list_followers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (list_id, user_id)
);
CREATE TABLE IF NOT EXISTS list_pins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (list_id, user_id)
);
CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  is_group INTEGER DEFAULT 0,
  group_name TEXT,
  group_avatar_url TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS conversation_participants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_read_message_id INTEGER DEFAULT 0,
  UNIQUE (conversation_id, user_id)
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  is_read INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  image_url TEXT
);
CREATE TABLE IF NOT EXISTS message_reactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (message_id, user_id, emoji)
);
CREATE TABLE IF NOT EXISTS follows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  following_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (follower_id, following_id)
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER REFERENCES posts(id) ON DELETE CASCADE,
  comment_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
  is_read INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  data TEXT
);
CREATE TABLE IF NOT EXISTS notification_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  likes INTEGER DEFAULT 1,
  retweets INTEGER DEFAULT 1,
  replies INTEGER DEFAULT 1,
  follows INTEGER DEFAULT 1,
  mentions INTEGER DEFAULT 1,
  comment_likes INTEGER DEFAULT 1,
  comment_retweets INTEGER DEFAULT 1,
  tips INTEGER DEFAULT 1,
  quotes INTEGER DEFAULT 1,
  gifts INTEGER DEFAULT 1,
  handle_sales INTEGER DEFAULT 1,
  transfers INTEGER DEFAULT 1,
  dms INTEGER DEFAULT 1,
  bet_results INTEGER DEFAULT 1,
  poll_ended INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS follow_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (requester_id, target_id)
);
CREATE TABLE IF NOT EXISTS drafts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  image_url TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS user_blocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, blocked_user_id)
);
CREATE TABLE IF NOT EXISTS user_mutes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  muted_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, muted_user_id)
);
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reported_post_id INTEGER REFERENCES posts(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS search_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  query TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS hashtag_follows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hashtag TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, hashtag)
);
CREATE TABLE IF NOT EXISTS post_edit_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  edited_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS oauth_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  provider_email TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (provider, provider_user_id)
);
CREATE TABLE IF NOT EXISTS user_verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  verification_type TEXT NOT NULL DEFAULT 'blue',
  verified_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME
);
CREATE TABLE IF NOT EXISTS bookmark_folders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS profile_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS post_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  viewer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS wallets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  balance INTEGER DEFAULT 0,
  locked_balance INTEGER DEFAULT 0,
  total_earned INTEGER DEFAULT 0,
  total_spent INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  description TEXT,
  related_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  related_post_id INTEGER REFERENCES posts(id) ON DELETE SET NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS transfers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  message TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  fee INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS daily_bonuses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  claimed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  claimed_date TEXT NOT NULL,
  streak INTEGER DEFAULT 1,
  amount INTEGER NOT NULL,
  UNIQUE (user_id, claimed_date)
);
CREATE TABLE IF NOT EXISTS tips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER REFERENCES posts(id) ON DELETE SET NULL,
  amount INTEGER NOT NULL,
  message TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  fee INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS coin_transfer_idempotency (
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  receiver_id INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  related_post_id INTEGER,
  message TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (sender_id, idempotency_key)
);
CREATE TABLE IF NOT EXISTS idempotency_keys (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_json TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, scope, idempotency_key)
);
CREATE TABLE IF NOT EXISTS bets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  target_likes INTEGER NOT NULL,
  multiplier REAL NOT NULL DEFAULT 2.0,
  status TEXT DEFAULT 'active',
  payout INTEGER DEFAULT 0,
  expires_at DATETIME NOT NULL,
  settled_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS bounties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  poster_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  claimant_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  reward INTEGER NOT NULL,
  fee INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  delivery_note TEXT,
  expires_at DATETIME NOT NULL,
  featured_until DATETIME,
  claimed_at DATETIME,
  delivered_at DATETIME,
  completed_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS ads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  image_url TEXT,
  link_url TEXT,
  cost INTEGER NOT NULL,
  impressions INTEGER DEFAULT 0,
  clicks INTEGER DEFAULT 0,
  status TEXT DEFAULT 'active',
  starts_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  ends_at DATETIME NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS ad_clicks (
  ad_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  clicked_date TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (ad_id, user_id, clicked_date)
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  starts_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  auto_renew INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS super_likes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS shop_gifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  price INTEGER NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS handle_listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  price INTEGER NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'active',
  buyer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  sold_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS ai_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME,
  expires_at DATETIME,
  revoked_at DATETIME
);
CREATE TABLE IF NOT EXISTS ai_token_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  used_at DATETIME
);
CREATE TABLE IF NOT EXISTS view_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME,
  expires_at DATETIME,
  revoked_at DATETIME
);
CREATE TABLE IF NOT EXISTS upload_files (
  path TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`;

export const ADDED_COLUMNS = {
  users: [
    "email_hash TEXT",
    "email_encrypted TEXT",
    "header_url TEXT",
    "location TEXT",
    "website TEXT",
    "birth_date TEXT",
    "is_private INTEGER DEFAULT 0",
    "dm_setting TEXT DEFAULT 'everyone'",
    "show_read_receipts INTEGER DEFAULT 1",
    "filter_low_quality INTEGER DEFAULT 1",
    "reset_token TEXT",
    "reset_token_expiry DATETIME",
    "verification_token_expiry DATETIME",
    "totp_secret TEXT",
    "totp_enabled INTEGER DEFAULT 0",
    "totp_secret_temp TEXT",
    "backup_codes TEXT",
    "backup_codes_temp TEXT",
    "totp_last_used_step INTEGER",
    "is_admin INTEGER DEFAULT 0",
    "is_suspended INTEGER DEFAULT 0",
    "is_verified INTEGER DEFAULT 0",
    "invite_code TEXT",
    "invited_by INTEGER REFERENCES users(id)",
    "invited_count INTEGER DEFAULT 0",
    "account_number TEXT",
    "login_key_hash TEXT",
    "login_key_issued_at TEXT",
    "username_changed_at TEXT",
    "username_change_count INTEGER DEFAULT 0",
    "language TEXT DEFAULT 'ja'",
    "is_ai INTEGER DEFAULT 0",
    "risk_label TEXT",
    "badge_label TEXT",
    "username_changes TEXT",
  ],
  posts: [
    "scheduled_at DATETIME",
    "is_published INTEGER DEFAULT 1",
    "views_count INTEGER DEFAULT 0",
    "quote_post_id INTEGER REFERENCES posts(id)",
    "reply_setting TEXT DEFAULT 'everyone'",
    "is_pinned INTEGER DEFAULT 0",
    "image_alt TEXT",
    "retweets_count INTEGER DEFAULT 0",
    "silent_quote INTEGER DEFAULT 0",
    "dislikes_count INTEGER DEFAULT 0",
    "boosted_until DATETIME",
    "spam_score INTEGER DEFAULT 0",
  ],
  comments: [
    "likes_count INTEGER DEFAULT 0",
    "retweets_count INTEGER DEFAULT 0",
    "views_count INTEGER DEFAULT 0",
    "dislikes_count INTEGER DEFAULT 0",
    "image_url TEXT",
  ],
  comment_replies: ["image_url TEXT"],
  bookmarks: ["folder_id INTEGER REFERENCES bookmark_folders(id)"],
  polls: ["notified_at DATETIME"],
  lists: ["cover_image_url TEXT"],
  conversations: ["is_group INTEGER DEFAULT 0", "group_name TEXT", "group_avatar_url TEXT"],
  conversation_participants: ["last_read_message_id INTEGER DEFAULT 0"],
  messages: ["image_url TEXT"],
  notifications: ["data TEXT"],
  notification_settings: [
    "comment_likes INTEGER DEFAULT 1",
    "comment_retweets INTEGER DEFAULT 1",
    "tips INTEGER DEFAULT 1",
    "quotes INTEGER DEFAULT 1",
    "gifts INTEGER DEFAULT 1",
    "handle_sales INTEGER DEFAULT 1",
    "transfers INTEGER DEFAULT 1",
    "dms INTEGER DEFAULT 1",
    "bet_results INTEGER DEFAULT 1",
    "poll_ended INTEGER DEFAULT 1",
  ],
  wallets: ["locked_balance INTEGER DEFAULT 0"],
  transfers: ["fee INTEGER DEFAULT 0"],
  daily_bonuses: ["claimed_date TEXT"],
  tips: ["fee INTEGER DEFAULT 0"],
  bounties: ["featured_until DATETIME"],
};

export const INDEXES = [
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_invite_code ON users(invite_code) WHERE invite_code IS NOT NULL",
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_account_number ON users(account_number) WHERE account_number IS NOT NULL",
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_login_key_hash ON users(login_key_hash) WHERE login_key_hash IS NOT NULL",
  "CREATE INDEX IF NOT EXISTS idx_users_is_ai ON users(is_ai, is_suspended)",
  "CREATE INDEX IF NOT EXISTS idx_users_username ON users(username)",
  "CREATE INDEX IF NOT EXISTS idx_users_verified ON users(is_verified DESC)",
  "CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(refresh_token)",
  "CREATE INDEX IF NOT EXISTS idx_posts_user_id ON posts(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_posts_scheduled ON posts(scheduled_at) WHERE is_published = 0",
  "CREATE INDEX IF NOT EXISTS idx_posts_published_created ON posts(is_published, created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_posts_feed ON posts(is_published, user_id, created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_likes_post_id ON likes(post_id)",
  "CREATE INDEX IF NOT EXISTS idx_likes_user_id ON likes(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_likes_user_post ON likes(user_id, post_id)",
  "CREATE INDEX IF NOT EXISTS idx_comments_post_id ON comments(post_id)",
  "CREATE INDEX IF NOT EXISTS idx_comments_user_id ON comments(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_retweets_post_id ON retweets(post_id)",
  "CREATE INDEX IF NOT EXISTS idx_retweets_user_id ON retweets(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_retweets_user_post ON retweets(user_id, post_id)",
  "CREATE INDEX IF NOT EXISTS idx_retweets_created ON retweets(created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_bookmarks_user_id ON bookmarks(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_bookmarks_user_post ON bookmarks(user_id, post_id)",
  "CREATE INDEX IF NOT EXISTS idx_dislikes_user_post ON dislikes(user_id, post_id)",
  "CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action)",
  "CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at)",
  "CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id)",
  "CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages(sender_id)",
  "CREATE INDEX IF NOT EXISTS idx_follows_follower ON follows(follower_id)",
  "CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following_id)",
  "CREATE INDEX IF NOT EXISTS idx_follows_follower_following ON follows(follower_id, following_id)",
  "CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(user_id, is_read)",
  "CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_drafts_user_id ON drafts(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_user_blocks_user ON user_blocks(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked ON user_blocks(blocked_user_id)",
  "CREATE INDEX IF NOT EXISTS idx_user_mutes_user ON user_mutes(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_search_history_user ON search_history(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_profile_views_profile ON profile_views(profile_user_id, viewed_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_profile_views_viewer ON profile_views(viewer_user_id, viewed_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_post_views_post ON post_views(post_id, viewed_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_post_views_viewer ON post_views(viewer_user_id, viewed_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_wallets_user ON wallets(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_transactions_created ON transactions(created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_transfers_sender ON transfers(sender_id)",
  "CREATE INDEX IF NOT EXISTS idx_transfers_receiver ON transfers(receiver_id)",
  "CREATE INDEX IF NOT EXISTS idx_daily_bonuses_user ON daily_bonuses(user_id)",
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_bonuses_user_date ON daily_bonuses(user_id, claimed_date)",
  "CREATE INDEX IF NOT EXISTS idx_tips_receiver ON tips(receiver_id)",
  "CREATE INDEX IF NOT EXISTS idx_bets_user ON bets(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_bets_post ON bets(post_id)",
  "CREATE INDEX IF NOT EXISTS idx_bets_status ON bets(status)",
  "CREATE INDEX IF NOT EXISTS idx_bounties_status ON bounties(status, expires_at)",
  "CREATE INDEX IF NOT EXISTS idx_bounties_poster ON bounties(poster_id, created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_bounties_claimant ON bounties(claimant_id, created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_ads_user ON ads(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_ads_status ON ads(status)",
  "CREATE INDEX IF NOT EXISTS idx_ads_ends ON ads(ends_at)",
  "CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_subscriptions_type ON subscriptions(type)",
  "CREATE INDEX IF NOT EXISTS idx_subscriptions_expires ON subscriptions(expires_at)",
  "CREATE INDEX IF NOT EXISTS idx_shop_gifts_receiver ON shop_gifts(receiver_id)",
  "CREATE INDEX IF NOT EXISTS idx_handle_listings_seller ON handle_listings(seller_id)",
  "CREATE INDEX IF NOT EXISTS idx_handle_listings_status ON handle_listings(status)",
  "CREATE INDEX IF NOT EXISTS idx_handle_listings_price ON handle_listings(price)",
  "CREATE INDEX IF NOT EXISTS idx_handle_listings_username ON handle_listings(username)",
  "CREATE INDEX IF NOT EXISTS idx_ai_tokens_user ON ai_tokens(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_ai_token_claims_user ON ai_token_claims(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_view_tokens_user ON view_tokens(user_id)",
];
