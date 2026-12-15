import { Database as SqlJsDatabase } from 'sql.js';

// 投票テーブル
export function createPollTables(db: SqlJsDatabase) {
  db.run(`
    CREATE TABLE IF NOT EXISTS polls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL UNIQUE,
      duration_minutes INTEGER NOT NULL,
      ends_at DATETIME NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )
  `);
  // 投票終了通知の送信済み印。列追加時点で既に終了している投票は
  // notified_at を埋めて通知の洪水を防ぐ（新規終了分だけ通知する）。
  try {
    db.run("ALTER TABLE polls ADD COLUMN notified_at DATETIME");
    db.run("UPDATE polls SET notified_at = CURRENT_TIMESTAMP WHERE datetime(ends_at) <= datetime('now')");
  } catch { /* 既存 */ }

  db.run(`
    CREATE TABLE IF NOT EXISTS poll_options (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      poll_id INTEGER NOT NULL,
      option_text TEXT NOT NULL,
      votes_count INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (poll_id) REFERENCES polls(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS poll_votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      poll_id INTEGER NOT NULL,
      option_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(poll_id, user_id),
      FOREIGN KEY (poll_id) REFERENCES polls(id) ON DELETE CASCADE,
      FOREIGN KEY (option_id) REFERENCES poll_options(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
}

// 監査・ログテーブル
export function createAuditTables(db: SqlJsDatabase) {
  db.run(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      user_id INTEGER,
      target_user_id INTEGER,
      ip_address TEXT,
      user_agent TEXT,
      details TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS login_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      device_info TEXT,
      location TEXT,
      success INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action)");
    db.run("CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at)");
  } catch { /* ignore */ }
}

// リストテーブル
export function createListTables(db: SqlJsDatabase) {
  db.run(`
    CREATE TABLE IF NOT EXISTS lists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      is_private INTEGER DEFAULT 0,
      cover_image_url TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  try { db.run("ALTER TABLE lists ADD COLUMN cover_image_url TEXT"); } catch { /* ignore */ }

  db.run(`
    CREATE TABLE IF NOT EXISTS list_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      list_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(list_id, user_id),
      FOREIGN KEY (list_id) REFERENCES lists(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS list_followers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      list_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(list_id, user_id),
      FOREIGN KEY (list_id) REFERENCES lists(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS list_pins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      list_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(list_id, user_id),
      FOREIGN KEY (list_id) REFERENCES lists(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
}

// メッセージテーブル
export function createMessageTables(db: SqlJsDatabase) {
  db.run(`
    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      is_group INTEGER DEFAULT 0,
      group_name TEXT,
      group_avatar_url TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  ["is_group INTEGER DEFAULT 0", "group_name TEXT", "group_avatar_url TEXT"].forEach(col => {
    try { db.run(`ALTER TABLE conversations ADD COLUMN ${col}`); } catch { /* ignore */ }
  });

  db.run(`
    CREATE TABLE IF NOT EXISTS conversation_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_read_message_id INTEGER DEFAULT 0,
      UNIQUE(conversation_id, user_id),
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      is_read INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  try { db.run("ALTER TABLE messages ADD COLUMN image_url TEXT"); } catch { /* ignore */ }

  db.run(`
    CREATE TABLE IF NOT EXISTS message_reactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      emoji TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(message_id, user_id, emoji),
      FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
}

// フォロー・通知テーブル
export function createSocialTables(db: SqlJsDatabase) {
  db.run(`
    CREATE TABLE IF NOT EXISTS follows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      follower_id INTEGER NOT NULL,
      following_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(follower_id, following_id),
      FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (following_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_follows_follower ON follows(follower_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following_id)");
  } catch { /* ignore */ }

  db.run(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      actor_id INTEGER NOT NULL,
      post_id INTEGER,
      comment_id INTEGER,
      is_read INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
      FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE
    )
  `);

  try { db.run("ALTER TABLE notifications ADD COLUMN data TEXT"); } catch { /* 既存 */ }
  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(user_id, is_read)");
  } catch { /* ignore */ }

  db.run(`
    CREATE TABLE IF NOT EXISTS notification_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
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
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  for (const col of ["comment_likes","comment_retweets","tips","quotes","gifts","handle_sales","transfers","dms","bet_results","poll_ended"]) {
    try { db.run(`ALTER TABLE notification_settings ADD COLUMN ${col} INTEGER DEFAULT 1`); } catch { /* 既存 */ }
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS follow_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requester_id INTEGER NOT NULL,
      target_id INTEGER NOT NULL,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(requester_id, target_id),
      FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
}

// その他のテーブル
export function createMiscTables(db: SqlJsDatabase) {
  db.run(`
    CREATE TABLE IF NOT EXISTS drafts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      image_url TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS user_blocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      blocked_user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, blocked_user_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (blocked_user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS user_mutes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      muted_user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, muted_user_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (muted_user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      category TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL,
      reported_user_id INTEGER,
      reported_post_id INTEGER,
      reason TEXT NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (reported_user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (reported_post_id) REFERENCES posts(id) ON DELETE SET NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS search_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      query TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS hashtag_follows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      hashtag TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, hashtag),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS post_edit_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      edited_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS oauth_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      provider TEXT NOT NULL,
      provider_user_id TEXT NOT NULL,
      provider_email TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(provider, provider_user_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS user_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      verification_type TEXT NOT NULL DEFAULT 'blue',
      verified_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS bookmark_folders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
}

// プロフィール閲覧履歴テーブル
export function createProfileViewsTable(db: SqlJsDatabase) {
  db.run(`
    CREATE TABLE IF NOT EXISTS profile_views (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_user_id INTEGER NOT NULL,
      viewer_user_id INTEGER NOT NULL,
      viewed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (profile_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (viewer_user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_profile_views_profile ON profile_views(profile_user_id, viewed_at DESC)");
    db.run("CREATE INDEX IF NOT EXISTS idx_profile_views_viewer ON profile_views(viewer_user_id, viewed_at DESC)");
  } catch { /* ignore */ }

  // 投稿閲覧履歴テーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS post_views (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      viewer_user_id INTEGER NOT NULL,
      viewed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
      FOREIGN KEY (viewer_user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_post_views_post ON post_views(post_id, viewed_at DESC)");
    db.run("CREATE INDEX IF NOT EXISTS idx_post_views_viewer ON post_views(viewer_user_id, viewed_at DESC)");
  } catch { /* ignore */ }
}

// インデックス作成
export function createIndexes(db: SqlJsDatabase) {
  try {
    // 投稿関連（フィード取得の高速化）
    db.run("CREATE INDEX IF NOT EXISTS idx_posts_user_id ON posts(user_id)");
    // 下書き（ユーザー別件数上限チェックの高速化）
    db.run("CREATE INDEX IF NOT EXISTS idx_drafts_user_id ON drafts(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at DESC)");
    db.run("CREATE INDEX IF NOT EXISTS idx_posts_scheduled ON posts(scheduled_at) WHERE is_published = 0");
    db.run("CREATE INDEX IF NOT EXISTS idx_posts_published_created ON posts(is_published, created_at DESC)");
    // 複合インデックス: フィード取得用（user_id + is_published + created_at）
    db.run("CREATE INDEX IF NOT EXISTS idx_posts_feed ON posts(is_published, user_id, created_at DESC)");
    
    // いいね・ブックマーク・リツイート（複合インデックス追加）
    db.run("CREATE INDEX IF NOT EXISTS idx_likes_post_id ON likes(post_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_likes_user_id ON likes(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_likes_user_post ON likes(user_id, post_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_bookmarks_user_id ON bookmarks(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_bookmarks_user_post ON bookmarks(user_id, post_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_retweets_post_id ON retweets(post_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_retweets_user_id ON retweets(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_retweets_user_post ON retweets(user_id, post_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_retweets_created ON retweets(created_at DESC)");
    db.run("CREATE INDEX IF NOT EXISTS idx_dislikes_user_post ON dislikes(user_id, post_id)");
    
    // コメント
    db.run("CREATE INDEX IF NOT EXISTS idx_comments_post_id ON comments(post_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_comments_user_id ON comments(user_id)");
    
    // ミュート・ブロック（フィード除外用）
    db.run("CREATE INDEX IF NOT EXISTS idx_user_mutes_user ON user_mutes(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_user_blocks_user ON user_blocks(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked ON user_blocks(blocked_user_id)");
    
    // フォロー（フォロー中タブ用）
    db.run("CREATE INDEX IF NOT EXISTS idx_follows_follower_following ON follows(follower_id, following_id)");
    
    // ユーザー（検索・プロフィール用）
    db.run("CREATE INDEX IF NOT EXISTS idx_users_username ON users(username)");
    db.run("CREATE INDEX IF NOT EXISTS idx_users_verified ON users(is_verified DESC)");
    
    // その他
    db.run("CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages(sender_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_search_history_user ON search_history(user_id)");
    
    // 通知（未読取得用）
    db.run("CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC)");
  } catch { /* ignore */ }
}
