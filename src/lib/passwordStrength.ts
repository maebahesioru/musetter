// パスワード要件を検証（API用）
export function validatePasswordRequirements(password: string): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (password.length < 8) {
    errors.push("パスワードは8文字以上である必要があります");
  }
  if (!/[a-z]/.test(password)) {
    errors.push("パスワードには小文字を含める必要があります");
  }
  if (!/[A-Z]/.test(password)) {
    errors.push("パスワードには大文字を含める必要があります");
  }
  if (!/[0-9]/.test(password)) {
    errors.push("パスワードには数字を含める必要があります");
  }
  if (!/[!@#$%^&*(),.?":{}|<>\-_=+\[\]\\;'`~]/.test(password)) {
    errors.push("パスワードには特殊文字を含める必要があります");
  }

  // 一般的なパスワードチェック
  const commonPasswords = [
    "password", "123456", "12345678", "qwerty", "abc123",
    "password1", "admin", "letmein", "welcome", "monkey",
    "dragon", "master", "login", "passw0rd", "hello"
  ];
  if (commonPasswords.some(p => password.toLowerCase().includes(p))) {
    errors.push("一般的なパスワードは使用できません");
  }

  // 連続文字チェック
  if (/(.)\1{2,}/.test(password)) {
    errors.push("同じ文字を3回以上連続で使用できません");
  }

  // 連番チェック
  if (/(?:012|123|234|345|456|567|678|789|890|abc|bcd|cde|def)/i.test(password)) {
    errors.push("連続した文字や数字は避けてください");
  }

  return { valid: errors.length === 0, errors };
}
