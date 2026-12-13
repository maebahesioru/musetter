import { createHash } from "node:crypto";

/**
 * セッション（リフレッシュトークン）の保存用ハッシュ。
 * DB を丸ごと抜かれても、保存値から Cookie のトークンを復元できないようにする。
 * 元トークンは署名付き JWT で十分なエントロピーを持つため、ソルト無しの SHA-256 で足りる。
 */
const HASH_PREFIX = "sha256:";

export function hashSessionToken(token: string): string {
  return HASH_PREFIX + createHash("sha256").update(token, "utf8").digest("hex");
}

