import { randomBytes } from "node:crypto";

import { compare, hash as bcryptHash } from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";

import { logAudit } from "./audit";
import { getClientIp, issueSession, setAuth } from "./auth";
import {
  addPepper,
  decrypt,
  encrypt,
  hashEmail,
  isEncryptionConfigured,
  isPepperConfigured,
} from "./crypto";
import { isSuspendedUser } from "./privacy";
import { fail, must, one, rows, run, saveDb, str, val, type Body, type Cols } from "./route";
import { hashOpaqueToken } from "./tokenHash";
import { verifySecondFactor } from "./totp";

export const checkPassword = async (
  password: string,
  stored = "$2b$12$PLD/cQXtgNI/9dkcJ5IbAO04f.ZZMht3bjGAZ2GoRIOZCNbG9nWPe",
) =>
  (isPepperConfigured() && (await compare(addPepper(password), stored))) ||
  (await compare(password, stored));
export const hashPassword = (password: string) =>
  bcryptHash(isPepperConfigured() ? addPepper(password) : password, 12);
export const randomCode = (n: number) =>
  [...randomBytes(n)]
    .map((b) => "0123456789ABCDEFGHJKMNPQRSTVWXYZ"[b % 32])
    .join("")
    .replace(/(.{4})(?=.)/g, "$1-");
export const normalizeAccountNumber = (s: string) =>
  s
    .replace(/[\s_-]/g, "")
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");

export const publicEmail = (email?: string | null) =>
  !email || email.startsWith("encrypted_") || email.endsWith("@musetter.local") ? null : email;
const find = (where: string, value: string | number, open = true) => {
  const user = one(`SELECT * FROM users WHERE ${where}`, value);
  if (open && user?.email_encrypted && isEncryptionConfigured()) {
    logAudit("EMAIL_DECRYPTED", {
      targetUserId: user.id,
      details: "Email decrypted for user " + user.id,
    });
    user.email = decrypt(user.email_encrypted);
  }
  return user;
};
export const userById = (id: number) => find("id = ?", id) ?? fail("ユーザーが見つかりません", 404);
export const userByName = (name: string) => find("LOWER(username) = LOWER(?)", name);
export const userByEmail = (email: string) =>
  find("email_hash = ?", hashEmail(email)) ?? find("email = ?", email);
export const userByNumber = (s: string) => {
  const n = normalizeAccountNumber(s);
  return n
    ? find("REPLACE(REPLACE(UPPER(account_number), '-', ''), ' ', '') = ?", n, false)
    : undefined;
};
export const userByKey = (hash: string) =>
  find(
    "login_key_hash = ? AND login_key_issued_at IS NOT NULL AND login_key_issued_at > datetime('now', '-365 days')",
    hash,
    false,
  );
export const getUserOwnEmail = (u: number) => {
  type Email = Cols<"users", "email" | "email_encrypted">;
  const { email, email_encrypted }: Partial<Email> =
    one("SELECT email, email_encrypted FROM users WHERE id = ?", u) ?? {};
  if (!email_encrypted || !isEncryptionConfigured()) return publicEmail(email);
  try {
    return decrypt(email_encrypted);
  } catch {
    return null;
  }
};

const seal = (email: string, except = 0) => {
  const hash = hashEmail(email),
    others = rows(
      "SELECT id, email_verified FROM users WHERE (email_hash = ? OR LOWER(email) = LOWER(?)) AND id != ?",
      hash,
      email,
      except,
    ),
    encrypted = isEncryptionConfigured() ? encrypt(email) : null;
  if (others.some((o) => o.email_verified === 1))
    throw new Error("このメールアドレスは既に使用されています");
  for (const { id } of others)
    run(
      "UPDATE users SET email = ?, email_hash = NULL, email_encrypted = NULL, email_verified = 0, verification_token = NULL, verification_token_expiry = NULL, reset_token = NULL, reset_token_expiry = NULL WHERE id = ?",
      `released_${id}@musetter.local`,
      id,
    );
  return [encrypted ? "encrypted_" + hash.slice(0, 8) : email, hash, encrypted];
};
export const createUser = (
  name: string,
  displayName: string,
  email: string,
  password: string,
  token: string | null,
  birthDate: string | null | undefined,
  number: string,
) => {
  const username = name.toLowerCase();
  if (val("SELECT 1 FROM users WHERE LOWER(username) = ?", username))
    throw new Error("このメールアドレスまたはユーザー名は既に使用されています");
  const hash = token && hashOpaqueToken(token),
    id = must(
      "INSERT INTO users (username, display_name, email, email_hash, email_encrypted, password, verification_token, verification_token_expiry, birth_date, account_number) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, CASE WHEN ?7 IS NULL THEN NULL ELSE datetime('now', '+24 hours') END, ?8, ?9) RETURNING id",
      username,
      displayName,
      ...seal(email),
      password,
      hash,
      birthDate || null,
      number,
    );
  saveDb();
  logAudit("USER_SIGNUP", { userId: id, details: "New user registered: " + username });
  return { id, email: publicEmail(email), username, display_name: displayName, email_verified: 0 };
};
export const attachEmailToUser = (u: number, email: string) => {
  run(
    "UPDATE users SET email = ?, email_hash = ?, email_encrypted = ?, email_verified = 0, verification_token = NULL, verification_token_expiry = NULL, reset_token = NULL, reset_token_expiry = NULL WHERE id = ?",
    ...seal(email, u),
    u,
  );
  saveDb();
};

export const issueLoginKey = (u: number) => {
  const key = "SK1-" + randomBytes(20).toString("hex").toUpperCase();
  run(
    "UPDATE users SET login_key_hash = ?, login_key_issued_at = CURRENT_TIMESTAMP WHERE id = ?",
    hashOpaqueToken(key).slice(7),
    u,
  );
  saveDb();
  return key;
};
export const clientOf = (r: NextRequest) => ({
  ipAddress: getClientIp(r),
  userAgent: r.headers.get("user-agent") || "unknown",
});
export const login = async (
  r: NextRequest,
  user: Cols<
    "users",
    "id" | "username" | "display_name" | "email" | "email_verified" | "totp_enabled"
  >,
  b: Body<"totpCode">,
  blocked = "",
  twoFactor = blocked,
  extra?: () => object,
) => {
  const { id, username, display_name, email_verified } = user,
    client = { userId: id, ...clientOf(r) };
  if (isSuspendedUser(id)) {
    logAudit("USER_LOGIN_FAILED", {
      ...client,
      details: "Login blocked: account suspended" + blocked,
    });
    fail("このアカウントは停止されています。管理者にお問い合わせください。", 403);
  }
  if (user.totp_enabled === 1) {
    const code = str(b.totpCode).trim(),
      ask = (error: string) => NextResponse.json({ error, requires2FA: true }, { status: 401 });
    if (!code) return ask("2段階認証コードを入力してください");
    if (!verifySecondFactor(id, code)) {
      logAudit("USER_LOGIN_FAILED", {
        ...client,
        details: "Login failed: invalid 2FA code" + twoFactor,
      });
      return ask("2段階認証コードが正しくありません");
    }
  }
  const more = extra?.();
  logAudit("USER_LOGIN", { ...client, details: "Login successful" });
  run(
    "INSERT INTO login_history (user_id, ip_address, user_agent, success) VALUES (?, ?, ?, 1)",
    id,
    client.ipAddress,
    client.userAgent,
  );
  run(
    "DELETE FROM sessions WHERE user_id = ? AND ip_address = ? AND IFNULL(user_agent, '') = ? OR datetime(expires_at) <= datetime('now')",
    id,
    client.ipAddress,
    client.userAgent,
  );
  const session = await issueSession(id, username, client.ipAddress, client.userAgent);
  return setAuth(
    NextResponse.json({
      data: {
        user: { id, email: publicEmail(user.email), username, display_name, email_verified },
        accessToken: session.accessToken,
        emailVerified: Boolean(email_verified),
        ...(email_verified ? {} : { warning: "email_unverified" }),
        ...more,
      },
    }),
    session,
  );
};
