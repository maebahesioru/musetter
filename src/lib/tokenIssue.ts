import { generateAccessToken, generateRefreshToken } from "@/lib/jwt";
import { createSession, rotateSessionIfCurrent } from "@/lib/session";

/**
 * セッション行を作成し、そのセッションに束縛したアクセストークンを発行する。
 * アクセストークンの payload には sid（sessions.id）が入るため、
 * ログアウトでセッション行が削除されるとアクセストークンも即座に失効する。
 */
export async function issueSessionTokens(
  userId: number,
  username: string,
  deviceInfo?: string,
  ipAddress?: string,
  userAgent?: string
): Promise<{ accessToken: string; refreshToken: string; sessionId: number }> {
  const refreshToken = await generateRefreshToken(userId, username);
  const sessionId = await createSession(userId, refreshToken, deviceInfo, ipAddress, userAgent);
  const accessToken = await generateAccessToken(userId, username, sessionId);
  return { accessToken, refreshToken, sessionId };
}

/**
 * 既存セッションのリフレッシュトークンを差し替え、同じセッションに束縛した
 * アクセストークンを発行する（リフレッシュ時のローテーション用）。
 */
export async function rotateSessionTokens(
  sessionId: number,
  userId: number,
  username: string,
  expectedRefreshToken: string
): Promise<{ accessToken: string; refreshToken: string } | null> {
  const refreshToken = await generateRefreshToken(userId, username);
  const rotated = await rotateSessionIfCurrent(sessionId, expectedRefreshToken, refreshToken);
  if (!rotated) return null;
  const accessToken = await generateAccessToken(userId, username, sessionId);
  return { accessToken, refreshToken };
}
