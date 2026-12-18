// 投稿本文の言語を文字種＋ストップワードで簡易判定する（クライアント/サーバー共用）。
// 投稿時に言語を保存していないため、翻訳ボタンの表示可否はこの判定で決める。
// 曖昧な短文は null（不明）を返し、呼び出し側でボタンを出してよい（Xも出す）。

import type { Locale } from "@/lib/i18n";

const STOPWORDS: Record<string, string[]> = {
  en: ["the", "is", "are", "and", "you", "this", "that", "with", "for", "have", "not", "but", "what", "when", "your", "just", "like", "from"],
  es: ["el", "la", "los", "las", "una", "uno", "que", "con", "por", "para", "esto", "pero", "como", "más", "muy", "también", "gracias", "hola"],
  fr: ["le", "la", "les", "une", "des", "que", "avec", "pour", "dans", "est", "pas", "plus", "merci", "bonjour", "mais", "vous", "nous"],
  de: ["der", "die", "das", "und", "ist", "ein", "eine", "mit", "für", "nicht", "auch", "aber", "ich", "du", "danke", "hallo", "sehr"],
  pt: ["o", "a", "os", "as", "um", "uma", "que", "com", "para", "não", "mais", "muito", "obrigado", "olá", "mas", "você", "também"],
};

/** URL・メンション・ハッシュタグ・絵文字等を除いた判定用テキスト */
export function stripForDetection(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[@#][\p{L}\p{N}_]+/gu, " ")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .trim();
}

export function detectTextLanguage(raw: string): Locale | null {
  const text = stripForDetection(raw);
  if (!text) return null;

  const kana = (text.match(/[\u3040-\u30FF\u31F0-\u31FF]/g) || []).length;
  const hangul = (text.match(/[\uAC00-\uD7AF\u1100-\u11FF]/g) || []).length;
  const han = (text.match(/[\u4E00-\u9FFF]/g) || []).length;
  const latin = (text.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;

  if (kana > 0) return "ja";
  if (hangul > 0 && hangul >= han) return "ko";
  if (han > 0 && han >= latin) return "zh";
  if (latin === 0) return null;

  // ラテン文字: 特殊文字とストップワードで推定
  const lower = ` ${text.toLowerCase()} `;
  const scores: Record<string, number> = { en: 0, es: 0, fr: 0, de: 0, pt: 0 };
  if (/[ñ¡¿]/.test(lower)) scores.es += 3;
  if (/[ß]/.test(lower)) scores.de += 3;
  if (/[ãõ]/.test(lower)) scores.pt += 3;
  if (/[ç]/.test(lower)) { scores.fr += 1; scores.pt += 1; }
  if (/[äöü]/.test(lower)) scores.de += 2;
  if (/[àâéèêëîïôùû]/.test(lower)) scores.fr += 1;
  if (/[áíóú]/.test(lower)) { scores.es += 1; scores.pt += 1; }

  const words = lower.split(/[^a-zà-öø-ÿ]+/).filter(Boolean);
  for (const [lang, stops] of Object.entries(STOPWORDS)) {
    for (const w of words) if (stops.includes(w)) scores[lang] += 2;
  }

  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  if (sorted[0][1] === 0) {
    // 手がかりなしの短文。英字のみなら en 寄りとして扱う
    return words.length <= 3 ? null : "en";
  }
  return sorted[0][0] as Locale;
}
