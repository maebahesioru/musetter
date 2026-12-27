import type { Locale } from "@/lib/i18n";

const STOPWORDS = {
  en: "the is are and you this that with for have not but what when your just like from",
  es: "el la los las una uno que con por para esto pero como más muy también gracias hola",
  fr: "le la les une des que avec pour dans est pas plus merci bonjour mais vous nous",
  de: "der die das und ist ein eine mit für nicht auch aber ich du danke hallo sehr",
  pt: "o a os as um uma que com para não mais muito obrigado olá mas você também",
};
type Latin = keyof typeof STOPWORDS;
const HINTS: [RegExp, Partial<Record<Latin, number>>][] = [
  [/[ñ¡¿]/, { es: 3 }],
  [/ß/, { de: 3 }],
  [/[ãõ]/, { pt: 3 }],
  [/ç/, { fr: 1, pt: 1 }],
  [/[äöü]/, { de: 2 }],
  [/[àâéèêëîïôùû]/, { fr: 1 }],
  [/[áíóú]/, { es: 1, pt: 1 }],
];

export const stripForDetection = (s: string) =>
  s
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[@#][\p{L}\p{N}_]+/gu, " ")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .trim();
export const detectTextLanguage = (raw: string): Locale | null => {
  const text = stripForDetection(raw),
    lower = text.toLowerCase(),
    count = (re: RegExp) => text.match(re)?.length ?? 0,
    hangul = count(/[\uAC00-\uD7AF\u1100-\u11FF]/g),
    han = count(/[\u4E00-\u9FFF]/g),
    latin = count(/[A-Za-zÀ-ÖØ-öø-ÿ]/g),
    words = lower.split(/[^a-zà-öø-ÿ]+/).filter(Boolean);
  if (/[\u3040-\u30FF\u31F0-\u31FF]/.test(text)) return "ja";
  if (hangul && hangul >= han) return "ko";
  if (han && han >= latin) return "zh";
  if (!latin) return null;
  const LATIN: Latin[] = ["en", "es", "fr", "de", "pt"],
    [best] = LATIN.map((lang) => ({
      lang,
      score:
        HINTS.reduce((n, [re, add]) => n + (re.test(lower) ? (add[lang] ?? 0) : 0), 0) +
        2 * words.filter((w) => STOPWORDS[lang].split(" ").includes(w)).length,
    })).sort((a, b) => b.score - a.score);
  return best?.score ? best.lang : words.length <= 3 ? null : "en";
};
