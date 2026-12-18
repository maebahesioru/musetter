import { ja, enUS, zhCN, ko, es, fr, de, ptBR } from "date-fns/locale";
import type { Locale } from "./index";

export const DATE_FNS_LOCALES = {
  ja,
  en: enUS,
  zh: zhCN,
  ko,
  es,
  fr,
  de,
  pt: ptBR,
} as const satisfies Record<Locale, unknown>;
