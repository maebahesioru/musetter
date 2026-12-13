import crypto from "crypto";

/**
 * ログインキー（ログイン用ファイル）の生成・解析・ハッシュ化。
 *
 * 仕組み:
 *  - 登録時（および設定画面での再発行時）に 160bit の乱数を発行し、
 *    テキストファイルとしてダウンロードさせる。
 *  - DB には SHA-256 ハッシュのみを保存する（DB が漏れてもキーからログインできない）。
 *  - ログイン時はファイルをアップロードさせ、中身からキーを抜き出して照合する。
 *  - キー自体がパスワード相当の資格情報なので、ファイルは厳重に扱うよう案内する。
 */

export const LOGIN_KEY_PREFIX = "SK1-";

/** ファイル内・貼り付けテキスト内からキーを抜き出す（前後の説明文は無視する） */
const LOGIN_KEY_RE = /SK1-[0-9A-F]{16,80}/i;

/** 新しいログインキーを発行する（SK1- + 40桁の16進 = 160bit） */
export function generateLoginKey(): string {
  return LOGIN_KEY_PREFIX + crypto.randomBytes(20).toString("hex").toUpperCase();
}

/** 入力（ファイル全文でもキー単体でもよい）から正規化したキーを取り出す。無効なら null */
export function normalizeLoginKey(input: string): string | null {
  if (typeof input !== "string") return null;
  const match = input.match(LOGIN_KEY_RE);
  if (!match) return null;
  return match[0].toUpperCase();
}

/** DB 保存用ハッシュ */
export function hashLoginKey(key: string): string {
  const normalized = normalizeLoginKey(key) ?? key.trim().toUpperCase();
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

/**
 * 旧形式の控えファイル（アカウント番号＋パスフレーズ）から資格情報を取り出す。
 *
 * 2026-11-01 より前の登録では「ログインキー」が発行されておらず、
 * ダウンロードした `musetter-account-XXXX-XXXX-XXXX.txt` には
 * アカウント番号とパスフレーズだけが書かれている。
 * そうした控えでもそのままログインできるようにするための解析。
 */
export interface LegacyCredentials {
  accountNumber: string | null;
  passphrase: string | null;
}

const LEGACY_ACCOUNT_RE = /アカウント番号\s*[:：]\s*([A-Za-z0-9@._-]{3,40})/;
const LEGACY_PASSPHRASE_RE = /パスフレーズ\s*[:：]\s*(\S+)/;

export function extractLegacyCredentials(text: string): LegacyCredentials {
  if (typeof text !== "string") return { accountNumber: null, passphrase: null };
  const acct = text.match(LEGACY_ACCOUNT_RE);
  const pass = text.match(LEGACY_PASSPHRASE_RE);
  return {
    accountNumber: acct ? acct[1].trim() : null,
    passphrase: pass ? pass[1].trim() : null,
  };
}

/** ダウンロードさせるテキストファイルの中身 */
export function buildLoginKeyFile(params: {
  accountNumber: string;
  username: string;
  key: string;
  createdAt?: Date;
}): string {
  const createdAt = params.createdAt ?? new Date();
  return [
    "Musetter ログインキー",
    "=====================",
    "",
    "このファイルをログイン画面にアップロードすると、パスフレーズを入力せずにログインできます。",
    "このファイルはパスフレーズと同じ扱いです。他人に渡したり、公開の場所に置いたりしないでください。",
    "",
    "アカウント番号: " + params.accountNumber,
    "ユーザー名: @" + params.username,
    "ログインキー: " + params.key,
    "",
    "発行日時: " + createdAt.toISOString(),
    "",
    "キーを作り直すには、パスフレーズでログインして 設定 → セキュリティ → ログインキー から再発行してください。",
    "",
  ].join("\n");
}

/** ダウンロード時のファイル名 */
export function loginKeyFileName(username: string): string {
  return "musetter-login-key-" + username + ".txt";
}
