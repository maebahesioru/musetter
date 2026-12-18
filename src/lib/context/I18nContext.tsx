"use client";

// 表示言語のコンテキスト。X本家と同じく設定画面で切り替える。
// - ログイン中: アカウント設定（users.language）に保存し、再ログイン・別デバイスでも維持
// - 未ログイン: localStorage、無ければブラウザ言語、無ければ ja

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_LOCALE,
  detectLocale,
  intlLocale,
  isLocale,
  translate,
  type Locale,
  type MessageKey,
  type TranslateParams,
} from "@/lib/i18n";
import { useAuth } from "@/lib/context/AuthContext";

const STORAGE_KEY = "musetter-language";

interface I18nContextType {
  locale: Locale;
  setLocale: (locale: Locale) => Promise<boolean>;
  t: (key: MessageKey, params?: TranslateParams) => string;
  formatNumber: (value: number) => string;
  formatDate: (value: Date | string | number, options?: Intl.DateTimeFormatOptions) => string;
}

const I18nContext = createContext<I18nContextType | undefined>(undefined);

export function I18nProvider({ children }: { children: ReactNode }) {
  const { user, getAuthHeaders } = useAuth();
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);
  const userIdRef = useRef<number | null>(null);
  userIdRef.current = user?.id ?? null;

  const applyLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
    document.documentElement.lang = intlLocale(next);
  }, []);

  // 初期化: localStorage → ブラウザ言語
  useEffect(() => {
    let initial: Locale = DEFAULT_LOCALE;
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      initial = isLocale(stored) ? stored : detectLocale(navigator.language);
    } catch {
      initial = detectLocale(navigator.language);
    }
    setLocaleState(initial);
    document.documentElement.lang = intlLocale(initial);
  }, []);

  // ログインしたらアカウント保存値を優先する
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/users/language?userId=${user.id}`, {
          headers: getAuthHeaders(),
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { language?: string | null };
        if (isLocale(data.language)) applyLocale(data.language);
      } catch {
        /* 取得失敗時は現在の表示言語を維持 */
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const setLocale = useCallback(
    async (next: Locale): Promise<boolean> => {
      applyLocale(next);
      const userId = userIdRef.current;
      if (!userId) return true;
      try {
        const res = await fetch("/api/users/language", {
          method: "PUT",
          headers: { "Content-Type": "application/json", ...getAuthHeaders() },
          body: JSON.stringify({ userId, language: next }),
        });
        return res.ok;
      } catch {
        return false;
      }
    },
    [applyLocale, getAuthHeaders],
  );

  const value = useMemo<I18nContextType>(
    () => ({
      locale,
      setLocale,
      t: (key, params) => translate(locale, key, params),
      formatNumber: (n) => n.toLocaleString(intlLocale(locale)),
      formatDate: (v, options) =>
        new Intl.DateTimeFormat(intlLocale(locale), options).format(new Date(v)),
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextType {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}
