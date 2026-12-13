import { getDb } from "./db";

// 管理者チェック（is_adminフラグで検証）
export async function isAdmin(userId: number): Promise<boolean> {
  const db = await getDb();
  const result = db.exec(
    "SELECT id FROM users WHERE id = ? AND is_admin = 1",
    [userId]
  );
  return result.length > 0 && result[0].values.length > 0;
}
