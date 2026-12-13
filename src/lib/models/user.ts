import { getDb, saveDb } from "../db";
import type { Database as SqlJsDatabase } from "sql.js";
import {
  encrypt,
  decrypt,
  hashEmail,
  isEncryptionConfigured,
} from "../crypto";
import { logAudit } from "../audit";
import { normalizeAccountNumber } from "../accountNumber";
import { hashOpaqueToken } from "../tokenHash";

// 内部用（認証処理でのみ使用）- 機密情報を含む
export interface UserInternal {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  header_url: string | null;
  bio: string | null;
  location: string | null;
  website: string | null;
  birth_date: string | null;
  email: string;
  email_hash: string | null;
  email_encrypted: string | null;
  password: string;
  email_verified: number;
  verification_token: string | null;
  account_number: string | null;
  created_at: string;
}

// 公開用 - 機密情報を含まない（birth_dateは非公開のため除外）
export interface User {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  header_url: string | null;
  bio: string | null;
  location: string | null;
  website: string | null;
  is_verified: number;
  created_at: string;
}

// 認証レスポンス用（メールは含むがパスワードは含まない）
export interface UserAuthResponse {
  id: number;
  username: string;
  display_name: string;
  email: string;
  email_verified: number;
}

// 公開可能なカラムのみ（パスワード、メール、トークン、birth_dateを除外）
const PUBLIC_COLUMNS =
  "id, username, display_name, avatar_url, header_url, bio, location, website, is_verified, created_at";

// DBの行データをオブジェクトに変換するヘルパー
function rowToObject<T>(columns: string[], row: unknown[]): T {
  const obj: Record<string, unknown> = {};
  columns.forEach((col, idx) => {
    obj[col] = row[idx];
  });
  return obj as unknown as T;
}

// 暗号化されたメールを復号化（監査ログ付き）
async function decryptEmail(
  user: UserInternal,
  requesterId?: number
): Promise<string> {
  // 暗号化されたメールがある場合は復号化
  if (user.email_encrypted && isEncryptionConfigured()) {
    await logAudit("EMAIL_DECRYPTED", {
      userId: requesterId,
      targetUserId: user.id,
      details: `Email decrypted for user ${user.id}`,
    });
    return decrypt(user.email_encrypted);
  }
  // 暗号化されていない場合はそのまま返す（移行期間用）
  return user.email;
}


// 公開用 - 機密情報なし
export async function getUserById(id: number): Promise<User | undefined> {
  const db = await getDb();
  const result = db.exec(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`, [id]);
  
  if (result.length === 0 || result[0].values.length === 0) return undefined;
  
  return rowToObject<User>(result[0].columns, result[0].values[0]);
}

// 公開用 - 機密情報なし（大文字小文字を区別しない）

// 認証用 - 内部でのみ使用（パスワード検証に必要）
// ハッシュ化されたメールで検索し、暗号化されたメールを復号化
export async function getUserByEmailForAuth(
  email: string
): Promise<UserInternal | undefined> {
  const db = await getDb();

  // まずハッシュで検索（暗号化対応後）
  const emailHash = hashEmail(email);
  let result = db.exec("SELECT * FROM users WHERE email_hash = ?", [emailHash]);

  // ハッシュで見つからない場合は平文で検索（移行期間用）
  if (result.length === 0 || result[0].values.length === 0) {
    result = db.exec("SELECT * FROM users WHERE email = ?", [email]);
  }

  if (result.length === 0 || result[0].values.length === 0) return undefined;

  const user = rowToObject<UserInternal>(result[0].columns, result[0].values[0]);

  // 暗号化されたメールを復号化
  if (user.email_encrypted && isEncryptionConfigured()) {
    user.email = await decryptEmail(user);
  }

  return user;
}

// 認証用 - ユーザーIDから内部情報を取得する。
// トークンに埋め込まれた username は発行時点の値で、改名後は古いまま残るため、
// 認証処理では必ず id で引き直す（改名後に 2FA 無効化が 404 になるバグの修正）。
export async function getUserByIdForAuth(
  id: number
): Promise<UserInternal | undefined> {
  const db = await getDb();
  const result = db.exec("SELECT * FROM users WHERE id = ?", [id]);

  if (result.length === 0 || result[0].values.length === 0) return undefined;

  const user = rowToObject<UserInternal>(result[0].columns, result[0].values[0]);

  if (user.email_encrypted && isEncryptionConfigured()) {
    user.email = await decryptEmail(user);
  }

  return user;
}

// 認証用 - 内部でのみ使用（パスワード検証に必要、大文字小文字を区別しない）
export async function getUserByUsernameForAuth(
  username: string
): Promise<UserInternal | undefined> {
  const db = await getDb();
  const result = db.exec("SELECT * FROM users WHERE LOWER(username) = LOWER(?)", [username]);

  if (result.length === 0 || result[0].values.length === 0) return undefined;

  const user = rowToObject<UserInternal>(result[0].columns, result[0].values[0]);

  // 暗号化されたメールを復号化
  if (user.email_encrypted && isEncryptionConfigured()) {
    user.email = await decryptEmail(user);
  }

  return user;
}


function getEmailClaims(
  db: SqlJsDatabase,
  emailHash: string,
  email: string
): Array<{ id: number; emailVerified: boolean }> {
  const result = db.exec(
    "SELECT id, email_verified FROM users WHERE email_hash = ? OR LOWER(email) = LOWER(?)",
    [emailHash, email]
  );
  if (result.length === 0) return [];
  return result[0].values.map((row) => ({
    id: Number(row[0]),
    emailVerified: Number(row[1]) === 1,
  }));
}

function releaseUnverifiedEmailClaim(db: SqlJsDatabase, userId: number): void {
  // email は NOT NULL UNIQUE のため、内部合成アドレスに置換して未確認 claim を解放する。
  db.run(
    "UPDATE users SET email = ?, email_hash = NULL, email_encrypted = NULL, email_verified = 0, verification_token = NULL, verification_token_expiry = NULL, reset_token = NULL, reset_token_expiry = NULL WHERE id = ?",
    ["released_" + userId + "@musetter.local", userId]
  );
}

function releaseUnverifiedEmailClaims(
  db: SqlJsDatabase,
  claims: Array<{ id: number; emailVerified: boolean }>
): void {
  if (claims.some((claim) => claim.emailVerified)) {
    throw new Error("このメールアドレスは既に使用されています");
  }
  for (const claim of claims) {
    releaseUnverifiedEmailClaim(db, claim.id);
  }
}

export async function createUser(
  username: string,
  displayName: string,
  email: string,
  password: string,
  avatarUrl?: string,
  bio?: string,
  verificationToken?: string,
  birthDate?: string,
  accountNumber?: string
): Promise<UserAuthResponse> {
  const db = await getDb();

  // メールのハッシュ化と暗号化
  const emailHash = hashEmail(email);
  let emailEncrypted: string | null = null;
  let emailToStore = email; // 移行期間用に平文も保存

  if (isEncryptionConfigured()) {
    emailEncrypted = encrypt(email);
    // 暗号化が有効な場合、平文メールは空にする（セキュリティ強化）
    emailToStore = `encrypted_${emailHash.substring(0, 8)}`;
  }

  // ユーザー名は大文字小文字を区別せず先に確認する（メール claim の解放前に弾く）。
  const existingUsername = db.exec(
    "SELECT id FROM users WHERE LOWER(username) = LOWER(?)",
    [username]
  );
  if (existingUsername.length > 0 && existingUsername[0].values.length > 0) {
    throw new Error("このメールアドレスまたはユーザー名は既に使用されています");
  }

  // 未確認メールは所有が証明されていないため排他的 claim としない。
  // 確認済み claim だけを拒否し、未確認 claim は解放して新規登録を許可する。
  const emailClaims = getEmailClaims(db, emailHash, email);
  releaseUnverifiedEmailClaims(db, emailClaims);

  // ユーザー名は小文字で正規化して保存
  const normalizedUsername = username.toLowerCase();
  const storedVerificationToken = verificationToken ? hashOpaqueToken(verificationToken) : null;

  db.run(
    `INSERT INTO users (username, display_name, email, email_hash, email_encrypted, password, avatar_url, bio, verification_token, verification_token_expiry, birth_date, account_number) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? IS NULL THEN NULL ELSE datetime('now', '+24 hours') END, ?, ?)`,
    [
      normalizedUsername,
      displayName,
      emailToStore,
      emailHash,
      emailEncrypted,
      password,
      avatarUrl || null,
      bio || null,
      storedVerificationToken,
      storedVerificationToken,
      birthDate || null,
      accountNumber || null,
    ]
  );

  await saveDb();

  // 監査ログ
  const userResult = db.exec("SELECT id FROM users WHERE username = ?", [normalizedUsername]);
  const userId = userResult[0]?.values[0]?.[0] as number;

  await logAudit("USER_SIGNUP", {
    userId,
    details: `New user registered: ${normalizedUsername}`,
  });

  // 公開情報のみ返す（パスワードは絶対に返さない）
  return {
    id: userId,
    username: normalizedUsername,
    display_name: displayName,
    email, // 元のメールアドレスを返す（暗号化前）
    email_verified: 0,
  };
}

export async function verifyUserEmail(token: string): Promise<boolean> {
  const db = await getDb();

  const result = db.exec(
    "SELECT id FROM users WHERE verification_token = ? AND verification_token_expiry IS NOT NULL AND verification_token_expiry > datetime('now')",
    [hashOpaqueToken(token)]
  );
  if (result.length === 0 || result[0].values.length === 0) {
    return false;
  }

  const userId = result[0].values[0][0] as number;
  db.run(
    "UPDATE users SET email_verified = 1, verification_token = NULL, verification_token_expiry = NULL WHERE id = ?",
    [userId]
  );

  await saveDb();

  // 監査ログ
  await logAudit("USER_EMAIL_VERIFIED", {
    userId,
    details: `Email verified for user ${userId}`,
  });

  return true;
}

// 既存ユーザーのメールを暗号化（マイグレーション用）
export async function migrateUserEmails(): Promise<number> {
  const db = await getDb();

  if (!isEncryptionConfigured()) {
    console.warn("Encryption not configured - skipping migration");
    return 0;
  }

  // 暗号化されていないユーザーを取得
  const result = db.exec(
    "SELECT id, email FROM users WHERE email_encrypted IS NULL AND email NOT LIKE 'encrypted_%'"
  );

  if (result.length === 0 || result[0].values.length === 0) {
    return 0;
  }

  let migratedCount = 0;

  for (const row of result[0].values) {
    const userId = row[0] as number;
    const email = row[1] as string;

    const emailHash = hashEmail(email);
    const emailEncrypted = encrypt(email);
    const emailToStore = `encrypted_${emailHash.substring(0, 8)}`;

    db.run(
      "UPDATE users SET email = ?, email_hash = ?, email_encrypted = ? WHERE id = ?",
      [emailToStore, emailHash, emailEncrypted, userId]
    );

    migratedCount++;
  }

  await saveDb();

  await logAudit("ADMIN_ACTION", {
    details: `Migrated ${migratedCount} user emails to encrypted format`,
  });

  return migratedCount;
}

/** アカウント番号で認証用ユーザーを取得する（区切り・大小・O/I/L の揺れを吸収） */
/**
 * クライアントへ返してよいメールアドレスを返す。
 * - 内部合成アドレス（acct_xxx@musetter.local / x.mirror.musetter.local）は null
 * - 暗号化保存された値（encrypted_xxxx）は null
 * アカウント番号方式では実メールを持たないユーザーが大多数なので、
 * 内部表現が UI に漏れないようここで正規化する。
 */
// 本人向け: 自分のメールアドレスを復号して返す（未設定・合成アドレスは null）
export async function getUserOwnEmail(userId: number): Promise<string | null> {
  const db = await getDb();
  const result = db.exec(
    "SELECT email, email_encrypted FROM users WHERE id = ?",
    [userId]
  );
  if (result.length === 0 || result[0].values.length === 0) return null;

  const email = result[0].values[0][0] as string | null;
  const emailEncrypted = result[0].values[0][1] as string | null;

  if (emailEncrypted && isEncryptionConfigured()) {
    try {
      return decrypt(emailEncrypted);
    } catch {
      return null;
    }
  }

  return publicEmail({ email });
}

export function publicEmail(user: { email?: string | null }): string | null {
  const email = user.email;
  if (!email) return null;
  if (email.startsWith("encrypted_")) return null;
  if (email.endsWith("@musetter.local")) return null;
  return email;
}

export async function getUserByAccountNumberForAuth(
  input: string
): Promise<UserInternal | undefined> {
  const normalized = normalizeAccountNumber(input);
  if (!normalized) return undefined;
  const db = await getDb();
  const result = db.exec(
    "SELECT * FROM users WHERE REPLACE(REPLACE(UPPER(account_number), '-', ''), ' ', '') = ?",
    [normalized]
  );
  if (result.length === 0 || result[0].values.length === 0) return undefined;
  return rowToObject<UserInternal>(result[0].columns, result[0].values[0]);
}

/** ログインキー（ハッシュ）からユーザーを引く */
export async function getUserByLoginKeyHash(
  hash: string
): Promise<UserInternal | undefined> {
  const db = await getDb();
  // ログインキーはフルクレデンシャルなので 365 日で失効させる（再発行で更新される）
  const result = db.exec("SELECT * FROM users WHERE login_key_hash = ? AND login_key_issued_at IS NOT NULL AND login_key_issued_at > datetime('now', '-365 days')", [hash]);
  if (result.length === 0 || result[0].values.length === 0) return undefined;
  return rowToObject<UserInternal>(result[0].columns, result[0].values[0]);
}

/** メールアドレスを後付けする（アカウント番号方式で登録したユーザーの復旧経路） */
export async function attachEmailToUser(
  userId: number,
  email: string
): Promise<void> {
  const db = await getDb();
  const emailHash = hashEmail(email);
  // 他ユーザーの未確認 claim は解放し、確認済み claim だけを拒否する。
  const emailClaims = getEmailClaims(db, emailHash, email).filter((claim) => claim.id !== userId);
  releaseUnverifiedEmailClaims(db, emailClaims);
  let emailToStore = email;
  let emailEncrypted: string | null = null;
  if (isEncryptionConfigured()) {
    emailEncrypted = encrypt(email);
    emailToStore = `encrypted_${emailHash.substring(0, 8)}`;
  }
  db.run(
    "UPDATE users SET email = ?, email_hash = ?, email_encrypted = ?, email_verified = 0, verification_token = NULL, verification_token_expiry = NULL, reset_token = NULL, reset_token_expiry = NULL WHERE id = ?",
    [emailToStore, emailHash, emailEncrypted, userId]
  );
  await saveDb();
}
