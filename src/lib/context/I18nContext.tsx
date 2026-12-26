"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { send } from "@/lib/apiAuth";
import { useAuth } from "@/lib/context/AuthContext";
import {
  detectLocale,
  intlLocale,
  isLocale,
  translate,
  type Locale,
  type MessageKey,
  type TranslateParams,
} from "@/lib/i18n";

const KEY = "musetter-language";
const make = (locale: Locale) => ({
  locale,
  t: (key: MessageKey, params?: TranslateParams) => translate(locale, key, params),
  formatNumber: (n: number) => n.toLocaleString(intlLocale(locale)),
  formatDate: (v: Date | string | number, options?: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(intlLocale(locale), options).format(new Date(v)),
});
const show = (set: (l: Locale) => void, l: Locale) => {
  set(l);
  document.documentElement.lang = intlLocale(l);
};
const save: typeof show = (set, l) => {
  try {
    localStorage[KEY] = l;
  } catch {}
  show(set, l);
};
const ignore: (l: Locale) => Promise<boolean> = async () => true;
const I18nContext = createContext({ ...make("ja"), setLocale: ignore });
export const useI18n = () => useContext(I18nContext);

export function I18nProvider({ children }: { children: ReactNode }) {
  const { user, getAuthHeaders } = useAuth(),
    [locale, setState] = useState<Locale>("ja"),
    userId = useRef<number | undefined>(undefined);
  useEffect(() => {
    userId.current = user?.id;
  }, [user]);
  useEffect(() => {
    let stored;
    try {
      stored = localStorage[KEY];
    } catch {}
    show(setState, isLocale(stored) ? stored : detectLocale(navigator.language));
  }, []);
  const id = user?.id,
    headers = useEffectEvent(() => getAuthHeaders());
  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/users/language?userId=" + id, { headers: headers() });
        if (!res.ok || cancelled) return;
        const { language } = await res.json();
        if (isLocale(language)) save(setState, language);
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);
  const setLocale = useCallback(
    async (language: Locale) => {
      save(setState, language);
      if (!userId.current) return true;
      try {
        return (
          await send("/api/users/language", { userId: userId.current, language }, "PUT", {
            "Content-Type": "application/json",
            ...getAuthHeaders(),
          })
        ).ok;
      } catch {
        return false;
      }
    },
    [getAuthHeaders],
  );
  return (
    <I18nContext.Provider
      value={useMemo(() => ({ ...make(locale), setLocale }), [locale, setLocale])}
    >
      {children}
    </I18nContext.Provider>
  );
}
