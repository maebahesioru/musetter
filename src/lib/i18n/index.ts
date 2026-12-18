import ja, { type MessageKey } from "./ja";
import en from "./en";
import zh from "./zh";
import ko from "./ko";
import es from "./es";
import fr from "./fr";
import de from "./de";
import pt from "./pt";

export type { MessageKey };

export const LOCALES = ["ja", "en", "zh", "ko", "es", "fr", "de", "pt"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "ja";

export const dictionaries: Record<Locale, Record<MessageKey, string>> = {
  ja,
  en,
  zh,
  ko,
  es,
  fr,
  de,
  pt,
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** ブラウザ言語（navigator.language 等）から対応ロケールを推定する。 */
export function detectLocale(language: string | null | undefined): Locale {
  if (!language) return DEFAULT_LOCALE;
  const primary = language.toLowerCase().split("-")[0];
  return isLocale(primary) ? primary : DEFAULT_LOCALE;
}

/** Intl 用の BCP47 タグ。 */
export function intlLocale(locale: Locale): string {
  switch (locale) {
    case "zh":
      return "zh-CN";
    case "pt":
      return "pt-BR";
    default:
      return locale;
  }
}

export type TranslateParams = Record<string, string | number>;

/** 辞書引き。欠落キーは ja にフォールバックし、{name} 形式を置換する。 */
export function translate(locale: Locale, key: MessageKey, params?: TranslateParams): string {
  let text = dictionaries[locale][key] ?? ja[key] ?? key;
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}
