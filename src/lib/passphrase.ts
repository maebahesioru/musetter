import { randomBytes } from "crypto";

/**
 * パスフレーズの自動発行（取引所型アカウントの「自動発行（推奨）」経路）
 *
 * - Crockford Base32（I / L / O / U を除く）4桁 × 4組 = 20文字。うち実データは16文字 = 80bit。
 * - 80bit は総当たり不可能。ユーザーが考えた文字列より常に強い。
 * - 大文字と数字だけなので写し間違いが起きにくい（0/O, 1/I/L の混同を排除）。
 * - 生成値は発行時に一度だけレスポンスで返す。DB にはハッシュしか残らない。
 */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // I, L, O, U を除く Crockford

export function generatePassphrase(groups = 4, size = 4): string {
  const total = groups * size;
  const bytes = randomBytes(total);
  let raw = "";
  for (let i = 0; i < total; i++) {
    // 256 は 32 の倍数なので剰余に偏りはない
    raw += ALPHABET[bytes[i] % 32];
  }
  return raw.replace(new RegExp(`(.{${size}})(?=.)`, "g"), "$1-");
}
