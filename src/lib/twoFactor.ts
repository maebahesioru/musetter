import { getDb, saveDb } from "@/lib/db";
import { verifyTOTPWithStep } from "@/lib/totp";
import { checkRateLimit, resetRateLimit } from "@/lib/rateLimit";
import { decrypt, encrypt, isEncryptionConfigured } from "@/lib/crypto";

/**
 * 2段階認証コード（TOTP またはバックアップコード）を検証する。
 * バックアップコードは1回限りなので、成功したら使用済みのものを削除する。
 */
const TOTP_SECRET_PREFIX = "enc:";

/** TOTPシークレットを保存用に暗号化する（ENCRYPTION_KEY未設定の開発環境では平文のまま）。 */
export function protectTotpSecret(secret: string): string {
  if (!isEncryptionConfigured()) return secret;
  return TOTP_SECRET_PREFIX + encrypt(secret);
}

/** 保存済みTOTPシークレットを復号する。旧形式の平文はそのまま返す。 */
export function revealTotpSecret(stored: string): string {
  if (!stored.startsWith(TOTP_SECRET_PREFIX)) return stored;
  if (!isEncryptionConfigured()) {
    throw new Error("ENCRYPTION_KEY is required to decrypt TOTP secret");
  }
  return decrypt(stored.slice(TOTP_SECRET_PREFIX.length));
}

export async function verifySecondFactor(userId: number, code: string): Promise<boolean> {
  const normalized = code.trim().replace(/\s+/g, "").toUpperCase();
  if (!normalized) return false;

  // アカウント単位の2FA試行制限。IP制限だけでは分散IPで突破できるため、
  // 失敗が10回に達したら15分間は正しいコードでも通さない。
  const attemptKey = `2fa-attempt:${userId}`;
  const attemptLimit = checkRateLimit(attemptKey, {
    windowMs: 15 * 60 * 1000,
    maxRequests: 10,
  });
  if (!attemptLimit.allowed) return false;

  const db = await getDb();
  const result = db.exec("SELECT totp_secret, backup_codes FROM users WHERE id = ?", [userId]);
  if (result.length === 0 || result[0].values.length === 0) return false;
  const [secret, backupRaw] = result[0].values[0] as [string | null, string | null];

  // TOTP（6桁の数字）。同じタイムステップのコードは1回だけ使えるようCASで消費する。
  if (secret && /^[0-9]{6}$/.test(normalized)) {
    try {
      const step = await verifyTOTPWithStep(revealTotpSecret(secret), normalized);
      if (step !== null) {
        db.run(
          "UPDATE users SET totp_last_used_step = ? WHERE id = ? AND (totp_last_used_step IS NULL OR totp_last_used_step < ?)",
          [step, userId, step]
        );
        if (db.getRowsModified() > 0) {
          await saveDb();
          resetRateLimit(attemptKey);
          return true;
        }
        // 一致したが既に使用済みのステップ（リプレイ）
        return false;
      }
    } catch {
      /* fallthrough */
    }
  }

  // バックアップコード
  if (backupRaw) {
    try {
      const { decrypt, isEncryptionConfigured } = await import("@/lib/crypto");
      const json = isEncryptionConfigured() ? decrypt(backupRaw) : backupRaw;
      const codes = JSON.parse(json) as string[];
      const idx = codes.findIndex((c) => String(c).replace(/-/g, "").toUpperCase() === normalized.replace(/-/g, ""));
      if (idx >= 0) {
        const originalStored = backupRaw;
        codes.splice(idx, 1);
        const { encrypt } = await import("@/lib/crypto");
        const next = JSON.stringify(codes);
        // 比較交換（CAS）で消費する: 同時リクエストが同じコードを2回使うのを防ぐ
        db.run("UPDATE users SET backup_codes = ? WHERE id = ? AND backup_codes = ?", [
          isEncryptionConfigured() ? encrypt(next) : next,
          userId,
          originalStored,
        ]);
        if (db.getRowsModified() === 0) {
          return false;
        }
        await saveDb();
        resetRateLimit(attemptKey);
        return true;
      }
    } catch {
      /* ignore malformed backup codes */
    }
  }

  return false;
}

/** ユーザーが2段階認証を有効にしているか */
