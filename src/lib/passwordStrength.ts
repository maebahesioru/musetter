export interface PasswordStrength {
  score: number; // 0-4
  label: string;
  color: string;
  suggestions: string[];
  isValid: boolean;
}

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

export function checkPasswordStrength(password: string): PasswordStrength {
  let score = 0;
  const suggestions: string[] = [];

  // 長さチェック
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (password.length >= 16) score++;
  if (password.length < 8) {
    suggestions.push("8文字以上にしてください");
  }

  // 大文字チェック
  if (/[A-Z]/.test(password)) {
    score++;
  } else {
    suggestions.push("大文字を含めてください");
  }

  // 小文字チェック
  if (/[a-z]/.test(password)) {
    score++;
  } else {
    suggestions.push("小文字を含めてください");
  }

  // 数字チェック
  if (/[0-9]/.test(password)) {
    score++;
  } else {
    suggestions.push("数字を含めてください");
  }

  // 特殊文字チェック（必須）
  if (/[!@#$%^&*(),.?":{}|<>\-_=+\[\]\\;'`~]/.test(password)) {
    score++;
  } else {
    suggestions.push("特殊文字を含めてください（必須）");
  }

  // 連続文字チェック
  if (/(.)\1{2,}/.test(password)) {
    score--;
    suggestions.push("同じ文字の連続を避けてください");
  }

  // 一般的なパスワードチェック
  const commonPasswords = [
    "password", "123456", "12345678", "qwerty", "abc123",
    "password1", "admin", "letmein", "welcome", "monkey",
    "dragon", "master", "login", "passw0rd", "hello"
  ];
  if (commonPasswords.some(p => password.toLowerCase().includes(p))) {
    score = Math.max(0, score - 2);
    suggestions.push("一般的なパスワードは避けてください");
  }

  // スコアを0-4に正規化
  score = Math.max(0, Math.min(4, Math.floor(score / 2)));

  const labels = ["非常に弱い", "弱い", "普通", "強い", "非常に強い"];
  const colors = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#10b981"];

  // パスワード要件を満たしているか
  const { valid } = validatePasswordRequirements(password);

  return {
    score,
    label: labels[score],
    color: colors[score],
    suggestions: score < 3 ? suggestions.slice(0, 3) : [],
    isValid: valid,
  };
}
