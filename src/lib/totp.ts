import { createHmac, randomBytes } from "node:crypto";

import { decrypt, encrypt, isEncryptionConfigured } from "./crypto";
import { one, run, saveDb, val, type Cols } from "./db";
import { strings } from "./json";
import { forget, hit } from "./rateLimit";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const generateSecret = () =>
  [...randomBytes(20)]
    .map((b) => b.toString(2).padStart(8, "0"))
    .join("")
    .replace(/.{5}/g, (b) => BASE32.charAt(parseInt(b, 2)));
export const generateBackupCodes = () =>
  Array.from({ length: 10 }, () =>
    randomBytes(10)
      .toString("hex")
      .toUpperCase()
      .replace(/.{4}(?=.)/g, "$&-"),
  );
export const sealed = (text: string) => (isEncryptionConfigured() ? encrypt(text) : text);
export const unsealed = (text: string) => (isEncryptionConfigured() ? decrypt(text) : text);
export const protectTotpSecret = (secret: string) =>
  isEncryptionConfigured() ? "enc:" + encrypt(secret) : secret;
export const totpStep = (stored: string, code: string) => {
  if (stored.startsWith("enc:") && !isEncryptionConfigured())
    throw new Error("ENCRYPTION_KEY is required to decrypt TOTP secret");
  const secret = stored.startsWith("enc:") ? decrypt(stored.slice(4)) : stored,
    bits = Array.from(secret.toUpperCase())
      .filter((c) => BASE32.includes(c))
      .map((c) => BASE32.indexOf(c).toString(2).padStart(5, "0"))
      .join(""),
    key = Buffer.from(bits.match(/.{8}/g)?.map((b) => parseInt(b, 2)) ?? []),
    now = Math.floor(Date.now() / 30000);
  return (
    [now - 1, now, now + 1].find((step) => {
      const time = Buffer.alloc(8);
      time.writeBigUInt64BE(BigInt(step));
      const h = createHmac("sha1", key).update(time).digest();
      return (
        String((h.readUInt32BE(h.readUInt8(19) & 15) & 0x7fffffff) % 1000000).padStart(6, "0") ===
        code
      );
    }) ?? null
  );
};
export const verifySecondFactor = (u: number, input: string) => {
  const code = input.replace(/\s+/g, "").toUpperCase(),
    key = "2fa-attempt:" + u;
  if (!code || hit(key, 10, 900000)) return false;
  type Factors = Cols<"users", "totp_secret" | "backup_codes">;
  const { totp_secret, backup_codes }: Partial<Factors> =
      one("SELECT totp_secret, backup_codes FROM users WHERE id = ?", u) ?? {},
    ok = () => {
      saveDb();
      forget(key);
      return true;
    };
  try {
    const step = totp_secret && /^\d{6}$/.test(code) ? totpStep(totp_secret, code) : null;
    if (step !== null)
      return (
        !!val(
          "UPDATE users SET totp_last_used_step = ?1 WHERE id = ?2 AND (totp_last_used_step IS NULL OR totp_last_used_step < ?1) RETURNING id",
          step,
          u,
        ) && ok()
      );
  } catch {}
  if (!backup_codes) return false;
  try {
    const codes = strings(JSON.parse(unsealed(backup_codes))),
      i = codes.findIndex((c) => c.replace(/-/g, "").toUpperCase() === code.replace(/-/g, ""));
    if (i < 0) return false;
    codes.splice(i, 1);
    run("UPDATE users SET backup_codes = ? WHERE id = ?", sealed(JSON.stringify(codes)), u);
    return ok();
  } catch {
    return false;
  }
};
