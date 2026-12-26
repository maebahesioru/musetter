export const passwordErrors = (p: string) =>
  (
    [
      [p.length < 8, "パスワードは8文字以上である必要があります"],
      [!/[a-z]/.test(p), "パスワードには小文字を含める必要があります"],
      [!/[A-Z]/.test(p), "パスワードには大文字を含める必要があります"],
      [!/[0-9]/.test(p), "パスワードには数字を含める必要があります"],
      [
        !/[!@#$%^&*(),.?":{}|<>\-_=+[\]\\;'`~]/.test(p),
        "パスワードには特殊文字を含める必要があります",
      ],
      [
        /password|123456|qwerty|abc123|admin|letmein|welcome|monkey|dragon|master|login|passw0rd|hello/.test(
          p.toLowerCase(),
        ),
        "一般的なパスワードは使用できません",
      ],
      [/(.)\1{2,}/.test(p), "同じ文字を3回以上連続で使用できません"],
      [
        /012|123|234|345|456|567|678|789|890|abc|bcd|cde|def/i.test(p),
        "連続した文字や数字は避けてください",
      ],
    ] as const
  ).flatMap(([bad, message]) => (bad ? message : []));
