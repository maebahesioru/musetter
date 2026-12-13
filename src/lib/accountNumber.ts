import { randomBytes } from "crypto";

/**
 * アカウント番号（取引所型アカウントの識別子）
 *
 * - Crockford Base32 の12桁 = 60bit。レート制限（20回/5分/IP）前提なら総当たりは約48億年。
 * - 表示は 4-4-4 区切り。入力時は区切り・小文字・紛らわしい文字（O/I/L）を正規化する。
 * - これは「識別子」であって秘密ではない。秘密はパスフレーズ側が担う。
 * - 忘れてもユーザー名(@handle)でログインできるので、ロックアウトは起きない。
 */

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // I, L, O, U を除く Crockford

/** 12桁のアカウント番号を生成して XXXX-XXXX-XXXX 形式で返す */
export function generateAccountNumber(): string {
  const bytes = randomBytes(12);
  let raw = "";
  for (let i = 0; i < 12; i++) {
    // 256 は 32 の倍数なので剰余に偏りはない
    raw += ALPHABET[bytes[i] % 32];
  }
  return formatAccountNumber(raw);
}

/** 区切り文字を入れて 4-4-4 に整形する */
export function formatAccountNumber(input: string): string {
  const raw = input.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  return raw.replace(/(.{4})(?=.)/g, "$1-");
}

/** 入力ゆれを吸収する（区切り除去・大文字化・O→0, I/L→1） */
export function normalizeAccountNumber(input: string): string {
  return input
    .replace(/[\s_\-]/g, "")
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

/** アカウント番号として妥当な形か */

/** メール未登録ユーザーに割り当てる内部アドレス（ログインには使わせない） */
export function syntheticEmailFor(accountNumber: string): string {
  return `acct_${normalizeAccountNumber(accountNumber).toLowerCase()}@musetter.local`;
}
