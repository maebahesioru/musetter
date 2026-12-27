import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";

const KEY = process.env.ENCRYPTION_KEY || "",
  PEPPER = process.env.PASSWORD_PEPPER || "";
export const isEncryptionConfigured = () => KEY.length >= 32;
export const isPepperConfigured = () => PEPPER.length >= 16;
const required = (ok: boolean, name: string, min: number, where = "production environment") => {
  if (!ok) throw new Error(`${name} must be set in ${where} (min ${min} characters)`);
};
if (process.env.NODE_ENV === "production") {
  required(isEncryptionConfigured(), "ENCRYPTION_KEY", 32);
  required(isPepperConfigured(), "PASSWORD_PEPPER", 16);
}
const key = () => {
  required(isEncryptionConfigured(), "ENCRYPTION_KEY", 32, "environment variables");
  return scryptSync(KEY, process.env.ENCRYPTION_SALT || "default-salt-change-in-production", 32);
};

export const encrypt = (text: string) => {
  const k = key(),
    iv = randomBytes(16),
    c = createCipheriv("aes-256-gcm", k, iv),
    out = Buffer.concat([c.update(text), c.final()]);
  return [iv, c.getAuthTag(), out].map((b) => b.toString("hex")).join(":");
};
export const decrypt = (text: string) => {
  const k = key(),
    [iv, tag, data, extra] = text.split(":").map((s) => Buffer.from(s, "hex"));
  if (!iv || !tag || !data || extra) throw new Error("Invalid encrypted text format");
  const d = createDecipheriv("aes-256-gcm", k, iv).setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString();
};
export const hashEmail = (email: string) =>
  createHash("sha256").update(email.toLowerCase().trim()).digest("hex");
export const addPepper = (password: string) => password + PEPPER;
