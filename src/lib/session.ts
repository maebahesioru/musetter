import { getDb, saveDb } from "./db";
import { hashSessionToken } from "./sessionToken";

export interface Session {
  id: number;
  user_id: number;
  refresh_token: string;
  device_info: string | null;
  ip_address: string | null;
  user_agent: string | null;
  expires_at: string;
  created_at: string;
  last_used_at: string;
}

// セッションテーブルの初期化（db.tsで呼び出す）

export async function createSession(
  userId: number,
  refreshToken: string,
  deviceInfo?: string,
  ipAddress?: string,
  userAgent?: string
): Promise<number> {
  const db = await getDb();
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7); // 7日後

  db.run(
    `INSERT INTO sessions (user_id, refresh_token, device_info, ip_address, user_agent, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, hashSessionToken(refreshToken), deviceInfo || null, ipAddress || null, userAgent || null, expiresAt.toISOString()]
  );
  const result = db.exec("SELECT last_insert_rowid() as id");
  const sessionId = result[0]?.values[0]?.[0] as number;

  await saveDb();

  return sessionId;
}

export async function getSessionByToken(refreshToken: string): Promise<Session | null> {
  const db = await getDb();
  const result = db.exec("SELECT * FROM sessions WHERE refresh_token = ?", [hashSessionToken(refreshToken)]);
  
  if (result.length === 0 || result[0].values.length === 0) return null;
  
  const columns = result[0].columns;
  const row = result[0].values[0];
  const session: Record<string, unknown> = {};
  columns.forEach((col, idx) => {
    session[col] = row[idx];
  });
  return session as unknown as Session;
}

/**
 * セッションを維持したままリフレッシュトークンだけを差し替える（トークンローテーション）。
 * セッションIDを変えないので、このセッションに束縛されたアクセストークンは失効しない。
 */

/**
 * 現在の refresh_token が expectedRefreshToken と一致する場合だけ差し替える。
 * 同一トークンでの同時リフレッシュを片方だけ成功させるための CAS。
 */
export async function rotateSessionIfCurrent(
  sessionId: number,
  expectedRefreshToken: string,
  newRefreshToken: string
): Promise<boolean> {
  const db = await getDb();
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  db.run(
    "UPDATE sessions SET refresh_token = ?, last_used_at = CURRENT_TIMESTAMP, expires_at = ? WHERE id = ? AND refresh_token = ?",
    [
      hashSessionToken(newRefreshToken),
      expiresAt.toISOString(),
      sessionId,
      hashSessionToken(expectedRefreshToken),
    ]
  );

  if (db.getRowsModified() !== 1) return false;
  await saveDb();
  return true;
}

export async function getSessionById(sessionId: number): Promise<Session | null> {
  const db = await getDb();
  const result = db.exec("SELECT * FROM sessions WHERE id = ?", [sessionId]);

  if (result.length === 0 || result[0].values.length === 0) return null;

  const columns = result[0].columns;
  const row = result[0].values[0];
  const session: Record<string, unknown> = {};
  columns.forEach((col, idx) => {
    session[col] = row[idx];
  });
  return session as unknown as Session;
}

export async function getUserSessions(userId: number): Promise<Session[]> {
  const db = await getDb();
  const result = db.exec(
    "SELECT * FROM sessions WHERE user_id = ? AND datetime(expires_at) > datetime('now') ORDER BY last_used_at DESC",
    [userId]
  );
  
  if (result.length === 0) return [];
  
  const columns = result[0].columns;
  return result[0].values.map((row) => {
    const session: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      session[col] = row[idx];
    });
    return session as unknown as Session;
  });
}

export async function updateSessionLastUsed(sessionId: number): Promise<void> {
  const db = await getDb();
  db.run("UPDATE sessions SET last_used_at = datetime('now') WHERE id = ?", [sessionId]);
  await saveDb();
}

export async function deleteSession(refreshToken: string): Promise<void> {
  const db = await getDb();
  db.run("DELETE FROM sessions WHERE refresh_token = ?", [hashSessionToken(refreshToken)]);
  await saveDb();
}

export async function deleteUserSession(userId: number, sessionId: number): Promise<void> {
  const db = await getDb();
  db.run("DELETE FROM sessions WHERE id = ? AND user_id = ?", [sessionId, userId]);
  await saveDb();
}

export async function deleteAllUserSessions(userId: number): Promise<void> {
  const db = await getDb();
  db.run("DELETE FROM sessions WHERE user_id = ?", [userId]);
  await saveDb();
}

/**
 * 指定セッションだけを残して、そのユーザーの他のセッションをすべて削除する。
 * パスワード変更時に「今使っている端末は維持し、他の端末は強制ログアウト」させるために使う。
 * 削除した件数を返す。
 */
export async function deleteOtherUserSessions(userId: number, keepSessionId: number): Promise<number> {
  const db = await getDb();
  const before = db.exec("SELECT COUNT(*) FROM sessions WHERE user_id = ? AND id != ?", [userId, keepSessionId]);
  const count = Number(before[0]?.values[0]?.[0] ?? 0);
  db.run("DELETE FROM sessions WHERE user_id = ? AND id != ?", [userId, keepSessionId]);
  await saveDb();
  return count;
}

export async function cleanExpiredSessions(): Promise<number> {
  const db = await getDb();
  const result = db.exec("SELECT COUNT(*) FROM sessions WHERE datetime(expires_at) <= datetime('now')");
  const count = result[0]?.values[0]?.[0] as number || 0;
  
  db.run("DELETE FROM sessions WHERE datetime(expires_at) <= datetime('now')");
  await saveDb();
  
  return count;
}
