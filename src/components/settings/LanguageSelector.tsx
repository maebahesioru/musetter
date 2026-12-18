"use client";

// X本家と同じく設定画面に置く表示言語の選択。
// 選択はアカウント設定として保存され、再ログイン・別デバイスでも維持される。

import { useState } from "react";
import { Check, Globe } from "lucide-react";
import { LOCALES, type Locale, type MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/context/I18nContext";

export function LanguageSelector() {
  const { locale, setLocale, t } = useI18n();
  const [status, setStatus] = useState<"idle" | "saved" | "failed">("idle");

  const handleSelect = async (next: Locale) => {
    if (next === locale) return;
    const ok = await setLocale(next);
    setStatus(ok ? "saved" : "failed");
  };

  return (
    <section className="border-b border-border px-4 py-4" aria-label={t("settings.language")}>
      <div className="flex items-center gap-4">
        <Globe className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{t("settings.language")}</p>
          <p className="text-sm text-muted-foreground">{t("settings.languageDesc")}</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" role="listbox" aria-label={t("settings.language")}>
        {LOCALES.map((code) => {
          const selected = code === locale;
          return (
            <button
              key={code}
              type="button"
              role="option"
              aria-selected={selected}
              onClick={() => handleSelect(code)}
              className={`flex items-center justify-between rounded-full border px-4 py-2 text-sm font-bold transition-colors ${
                selected
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border hover:bg-secondary/50"
              }`}
            >
              <span>{t(`language.${code}` as MessageKey)}</span>
              {selected && <Check className="h-4 w-4" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {status !== "idle" && (
        <p className={`mt-2 text-sm ${status === "saved" ? "text-muted-foreground" : "text-destructive"}`} role="status">
          {status === "saved" ? t("settings.languageSaved") : t("settings.languageSaveFailed")}
        </p>
      )}
    </section>
  );
}
