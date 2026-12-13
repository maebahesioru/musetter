import crypto from "crypto";

// 環境変数から暗号化キーを取得
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || "";
const PASSWORD_PEPPER = process.env.PASSWORD_PEPPER || "";

// 本番環境での必須チェック
if (process.env.NODE_ENV === "production") {
  if (!ENCRYPTION_KEY || ENCRYPTION_KEY.length < 32) {
    throw new Error(
      "ENCRYPTION_KEY must be set in production environment (min 32 characters)"
    );
  }
  if (!PASSWORD_PEPPER || PASSWORD_PEPPER.length < 16) {
    throw new Error(
      "PASSWORD_PEPPER must be set in production environment (min 16 characters)"
    );
  }
}

// 暗号化キーの検証
function getEncryptionKey(): Buffer {
  if (!ENCRYPTION_KEY || ENCRYPTION_KEY.length < 32) {
    throw new Error(
      "ENCRYPTION_KEY must be set in environment variables (min 32 characters)"
    );
  }
  // 32バイトのキーを生成（ソルトも環境変数から取得）
  const salt = process.env.ENCRYPTION_SALT || "default-salt-change-in-production";
  return crypto.scryptSync(ENCRYPTION_KEY, salt, 32);
}

// AES-256-GCM暗号化
export function encrypt(text: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);

  let encrypted = cipher.update(text, "utf8", "hex");
  encrypted += cipher.final("hex");

  const authTag = cipher.getAuthTag();

  // IV + AuthTag + 暗号文を結合
  return iv.toString("hex") + ":" + authTag.toString("hex") + ":" + encrypted;
}

// AES-256-GCM復号化
export function decrypt(encryptedText: string): string {
  const key = getEncryptionKey();
  const parts = encryptedText.split(":");

  if (parts.length !== 3) {
    throw new Error("Invalid encrypted text format");
  }

  const iv = Buffer.from(parts[0], "hex");
  const authTag = Buffer.from(parts[1], "hex");
  const encrypted = parts[2];

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(encrypted, "hex", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
}

// メールアドレスのハッシュ化（検索用）
export function hashEmail(email: string): string {
  const normalizedEmail = email.toLowerCase().trim();
  return crypto.createHash("sha256").update(normalizedEmail).digest("hex");
}

// パスワードにPepperを追加
export function addPepper(password: string): string {
  if (!PASSWORD_PEPPER) {
    console.warn("PASSWORD_PEPPER is not set - using password without pepper");
    return password;
  }
  return password + PASSWORD_PEPPER;
}

// 暗号化キーが設定されているか確認
export function isEncryptionConfigured(): boolean {
  return !!ENCRYPTION_KEY && ENCRYPTION_KEY.length >= 32;
}

// Pepperが設定されているか確認
export function isPepperConfigured(): boolean {
  return !!PASSWORD_PEPPER && PASSWORD_PEPPER.length >= 16;
}
