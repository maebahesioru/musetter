import { createHash } from "node:crypto";

/**
 * メールで送る一度きりのトークンをDBに保存するためのハッシュ。
 * 生のトークンはメールURLにだけ含め、DB漏洩時の悪用を防ぐ。
 */
export function hashOpaqueToken(token: string): string {
  return "sha256:" + createHash("sha256").update(token, "utf8").digest("hex");
}
