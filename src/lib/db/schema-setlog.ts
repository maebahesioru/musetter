import { Database as SqlJsDatabase } from 'sql.js';

// setlog風「ログ部屋」: 招待制の閉じた部屋で、1時間ごとに今やってることを
// 画像・2〜3秒動画で残し、午前4時区切りで分割画面Vlogとして見る。
// 個人情報対策: 位置情報カラムを持たない / 既読カラムを持たない /
// 招待コードはハッシュのみ・期限付き・1回限り / エントリは失効日時付き。
export function createSetlogTables(db: SqlJsDatabase) {
  db.run(`
    CREATE TABLE IF NOT EXISTS setlog_rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      max_members INTEGER NOT NULL DEFAULT 12,
      delay_minutes INTEGER NOT NULL DEFAULT 60,
      retention_days INTEGER NOT NULL DEFAULT 30,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS setlog_members (
      room_id INTEGER NOT NULL REFERENCES setlog_rooms(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (room_id, user_id)
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS setlog_invites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id INTEGER NOT NULL REFERENCES setlog_rooms(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL UNIQUE,
      created_by INTEGER NOT NULL,
      expires_at DATETIME NOT NULL,
      used_at DATETIME,
      used_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS setlog_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id INTEGER NOT NULL REFERENCES setlog_rooms(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      slot_key TEXT NOT NULL,
      day_key TEXT NOT NULL,
      hour_slot INTEGER NOT NULL,
      media_url TEXT,
      media_type TEXT NOT NULL DEFAULT 'text',
      duration_seconds REAL,
      caption TEXT NOT NULL DEFAULT '',
      source_type TEXT NOT NULL DEFAULT 'capture',
      allowlist_source TEXT,
      privacy_check TEXT NOT NULL DEFAULT '{}',
      visible_at DATETIME NOT NULL,
      expires_at DATETIME NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (room_id, user_id, slot_key)
    )
  `);
  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_setlog_members_user ON setlog_members(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_setlog_entries_room_day ON setlog_entries(room_id, day_key, hour_slot)");
    db.run("CREATE INDEX IF NOT EXISTS idx_setlog_entries_expires ON setlog_entries(expires_at)");
  } catch { /* ignore */ }
}
