import { Database as SqlJsDatabase } from 'sql.js';
import { hashSessionToken } from '../sessionToken';

// ユーザーテーブル
export function createUsersTable(db: SqlJsDatabase) {
  db.run(`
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
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const userColumns = [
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
  ];

  userColumns.forEach(col => {
    try { db.run(`ALTER TABLE users ADD COLUMN ${col}`); } catch { /* ignore */ }
  });

  // 招待コードも同様に部分ユニークインデックスで重複を禁止する。
  // （SQLite は ALTER TABLE ADD COLUMN に UNIQUE を付けられないため、上の ALTER が失敗して
  //   invite_code 列そのものが作られず /api/invite が 500 になっていた）
  try {
    db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_invite_code ON users(invite_code) WHERE invite_code IS NOT NULL");
  } catch { /* ignore */ }

  // アカウント番号は識別子。NULL を許しつつ重複は禁止する（部分ユニークインデックス）
  try {
    db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_account_number ON users(account_number) WHERE account_number IS NOT NULL");
  } catch { /* ignore */ }

  // ログインキー（ダウンロードしたファイルをアップロードするだけでログイン）
  try {
    db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_login_key_hash ON users(login_key_hash) WHERE login_key_hash IS NOT NULL");
  } catch { /* ignore */ }
}

// セッションテーブル
export function createSessionsTable(db: SqlJsDatabase): boolean {
  let migrated = false;
  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      refresh_token TEXT NOT NULL UNIQUE,
      device_info TEXT,
      ip_address TEXT,
      user_agent TEXT,
      expires_at DATETIME NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_used_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(refresh_token)");
  } catch { /* ignore */ }

  // 旧バージョンはリフレッシュトークンを平文で保存していた。
  // 既存セッションをログアウトさせずに、起動時にハッシュへ移行する。
  try {
    const legacy = db.exec(
      "SELECT id, refresh_token FROM sessions WHERE refresh_token NOT LIKE 'sha256:%'"
    );
    if (legacy.length > 0) {
      for (const row of legacy[0].values) {
        const id = Number(row[0]);
        const token = row[1] === null || row[1] === undefined ? '' : String(row[1]);
        if (!Number.isSafeInteger(id) || id <= 0 || token === '') continue;
        db.run("UPDATE sessions SET refresh_token = ? WHERE id = ?", [hashSessionToken(token), id]);
        migrated = true;
      }
    }
  } catch { /* ignore */ }
  return migrated;
}

// 投稿テーブル
export function createPostsTable(db: SqlJsDatabase) {
  db.run(`
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      image_url TEXT,
      likes_count INTEGER DEFAULT 0,
      comments_count INTEGER DEFAULT 0,
      views_count INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  const postColumns = [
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
  ];

  postColumns.forEach(col => {
    try { db.run(`ALTER TABLE posts ADD COLUMN ${col}`); } catch { /* ignore */ }
  });
}

// いいね・コメント・リツイート・ブックマークテーブル
export function createEngagementTables(db: SqlJsDatabase) {
  db.run(`
    CREATE TABLE IF NOT EXISTS likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      post_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, post_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      post_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )
  `);

  ["likes_count INTEGER DEFAULT 0", "retweets_count INTEGER DEFAULT 0", "views_count INTEGER DEFAULT 0", "dislikes_count INTEGER DEFAULT 0", "image_url TEXT"].forEach(col => {
    try { db.run(`ALTER TABLE comments ADD COLUMN ${col}`); } catch { /* ignore */ }
  });

  db.run(`
    CREATE TABLE IF NOT EXISTS comment_likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      comment_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(comment_id, user_id),
      FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS comment_retweets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      comment_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(comment_id, user_id),
      FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS comment_bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      comment_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(comment_id, user_id),
      FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS comment_replies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      comment_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      likes_count INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  try { db.run("ALTER TABLE comment_replies ADD COLUMN image_url TEXT"); } catch { /* ignore */ }

  db.run(`
    CREATE TABLE IF NOT EXISTS retweets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      post_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, post_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      post_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, post_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )
  `);

  try { db.run("ALTER TABLE bookmarks ADD COLUMN folder_id INTEGER REFERENCES bookmark_folders(id)"); } catch { /* ignore */ }

  // タタナイ（良くないね）テーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS dislikes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      post_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, post_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )
  `);

  // コメントのタタナイテーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS comment_dislikes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      comment_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(comment_id, user_id),
      FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
}

// Web Push 購読テーブル（初回購読時に遅延作成せず起動時に用意する）
export function createPushSubscriptionsTable(db: SqlJsDatabase) {
  db.run(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
}
