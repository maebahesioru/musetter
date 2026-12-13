import { getDb, saveDb } from "./db";

// 管理操作のアクティビティログ。
// ルートハンドラから呼べるよう route.ts ではなく lib に置く（循環 import 回避）。

export async function ensureAdminActivityTable(): Promise<void> {
  const db = await getDb();
  db.run(`
    CREATE TABLE IF NOT EXISTS admin_activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id INTEGER,
      details TEXT,
      admin_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await saveDb();
}

export async function logAdminActivity(
  action: string,
  targetType?: string,
  targetId?: number,
  details?: string,
  adminId?: string
): Promise<void> {
  try {
    await ensureAdminActivityTable();
    const db = await getDb();
    db.run(
      `INSERT INTO admin_activity_logs (action, target_type, target_id, details, admin_id) VALUES (?, ?, ?, ?, ?)`,
      [action, targetType || null, targetId || null, details || null, adminId || "admin"]
    );
    await saveDb();
  } catch (error) {
    // ログ記録の失敗で管理操作そのものを失敗させない
    console.error("Failed to write admin activity log:", error);
  }
}
