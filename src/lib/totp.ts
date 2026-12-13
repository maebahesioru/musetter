// TOTP (Time-based One-Time Password) 実装
// RFC 6238準拠

const BASE32_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

// Base32エンコード
export function base32Encode(buffer: Uint8Array): string {
  let result = "";
  let bits = 0;
  let value = 0;

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      result += BASE32_CHARS[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    result += BASE32_CHARS[(value << (5 - bits)) & 31];
  }

  return result;
}

// Base32デコード
export function base32Decode(encoded: string): Uint8Array {
  const cleanedInput = encoded.toUpperCase().replace(/[^A-Z2-7]/g, "");
  const output = [];
  let bits = 0;
  let value = 0;

  for (const char of cleanedInput) {
    const index = BASE32_CHARS.indexOf(char);
    if (index === -1) continue;

    value = (value << 5) | index;
    bits += 5;

    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return new Uint8Array(output);
}

// シークレットキーを生成
export function generateSecret(): string {
  const buffer = new Uint8Array(20);
  crypto.getRandomValues(buffer);
  return base32Encode(buffer);
}

// HMAC-SHA1を計算
async function hmacSha1(key: Uint8Array, message: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key.buffer as ArrayBuffer,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, message.buffer as ArrayBuffer);
  return new Uint8Array(signature);
}

// TOTPコードを生成

// TOTPコードを検証し、一致したタイムステップを返す（前後1ステップも許容）
export async function verifyTOTPWithStep(
  secret: string,
  code: string,
  timeStep = 30,
  window = 1
): Promise<number | null> {
  const key = base32Decode(secret);
  const currentTime = Math.floor(Date.now() / 1000 / timeStep);

  for (let i = -window; i <= window; i++) {
    const time = currentTime + i;

    const timeBuffer = new Uint8Array(8);
    let t = time;
    for (let j = 7; j >= 0; j--) {
      timeBuffer[j] = t & 0xff;
      t = Math.floor(t / 256);
    }

    const hmac = await hmacSha1(key, timeBuffer);
    const offset = hmac[hmac.length - 1] & 0x0f;
    const generatedCode =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);

    const otp = (generatedCode % 1000000).toString().padStart(6, "0");

    if (otp === code) {
      return time;
    }
  }

  return null;
}

// TOTPコードを検証（前後1ステップも許容）
export async function verifyTOTP(
  secret: string,
  code: string,
  timeStep = 30,
  window = 1
): Promise<boolean> {
  return (await verifyTOTPWithStep(secret, code, timeStep, window)) !== null;
}

// QRコード用のOTPAuth URI を生成
export function generateOTPAuthURI(
  secret: string,
  accountName: string,
  issuer = "HikakinMania SNS"
): string {
  const encodedIssuer = encodeURIComponent(issuer);
  const encodedAccount = encodeURIComponent(accountName);
  return `otpauth://totp/${encodedIssuer}:${encodedAccount}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
}

// バックアップコードを生成
export function generateBackupCodes(count = 10): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const buffer = new Uint8Array(10);
    crypto.getRandomValues(buffer);
    const code = Array.from(buffer)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
    const groups = code.match(/.{1,4}/g) ?? [code];
    codes.push(groups.join("-"));
  }
  return codes;
}
