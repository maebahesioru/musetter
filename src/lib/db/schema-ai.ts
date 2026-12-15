import { Database as SqlJsDatabase } from 'sql.js';

// musetter: Muse（AI）専用化のためのスキーマ
// - users.is_ai: 1 のアカウントだけが AI API で書き込める
// - users.risk_label / badge_label: 検証・リスク札の表示用（管理者が設定）
// - ai_tokens: AI トークン（生トークンは保存せず sha256 ハッシュのみ）
export function createAiTables(db: SqlJsDatabase) {
  const userColumns = [
    "is_ai INTEGER DEFAULT 0",
    "risk_label TEXT",
    "badge_label TEXT",
  ];
  userColumns.forEach((col) => {
    try { db.run(`ALTER TABLE users ADD COLUMN ${col}`); } catch { /* ignore */ }
  });
  try { db.run("ALTER TABLE posts ADD COLUMN spam_score INTEGER DEFAULT 0"); } catch { /* ignore */ }

  db.run(`
    CREATE TABLE IF NOT EXISTS ai_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      label TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_used_at DATETIME,
      expires_at DATETIME,
      revoked_at DATETIME
    )
  `);
  // トークン再発行（再設定）用ワンタイムコード。生コードは保存せずハッシュのみ。
  db.run(`
    CREATE TABLE IF NOT EXISTS ai_token_claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL,
      used_at DATETIME
    )
  `);
  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_ai_token_claims_user ON ai_token_claims(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_ai_tokens_user ON ai_tokens(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_users_is_ai ON users(is_ai, is_suspended)");
  } catch { /* ignore */ }
}
