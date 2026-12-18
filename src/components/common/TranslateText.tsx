"use client";

// X本家方式の翻訳ボタン。本文の言語が表示言語と違うときだけ本文下に出す。
// 押すと /api/translate 経由で翻訳文を表示し、「原文を表示」で戻せる。

import { useMemo, useState } from "react";
import { useI18n } from "@/lib/context/I18nContext";
import { detectTextLanguage, stripForDetection } from "@/lib/detectLanguage";
import { isLocale, type Locale } from "@/lib/i18n";

interface Props {
  text: string;
  /** 翻訳文の表示（呼び出し側の本文表示に合わせる） */
  renderTranslated?: (translated: string) => React.ReactNode;
  className?: string;
  buttonClassName?: string;
}

export function TranslateText({ text, renderTranslated, className, buttonClassName }: Props) {
  const { t, locale } = useI18n();
  const [translated, setTranslated] = useState<string | null>(null);
  const [sourceLang, setSourceLang] = useState<Locale | null>(null);
  const [showTranslated, setShowTranslated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const detected = useMemo(() => detectTextLanguage(text), [text]);
  const hasLetters = useMemo(() => /[\p{L}]/u.test(stripForDetection(text)), [text]);

  // 同じ言語・文字なしは出さない。判定不明（短文）はX同様に出す
  if (!hasLetters || detected === locale) return null;

  const handleTranslate = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (translated) {
      setShowTranslated(true);
      return;
    }
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, target: locale }),
      });
      if (!res.ok) throw new Error("translate failed");
      const data = (await res.json()) as { translatedText?: string; source?: string | null };
      if (!data.translatedText) throw new Error("empty");
      setTranslated(data.translatedText);
      const src = data.source?.split("-")[0];
      setSourceLang(isLocale(src) ? src : detected);
      setShowTranslated(true);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={className} data-no-post-nav>
      {showTranslated && translated ? (
        <>
          {renderTranslated ? (
            renderTranslated(translated)
          ) : (
            <p className="mt-1 text-[15px] text-foreground whitespace-pre-wrap leading-normal break-words">
              {translated}
            </p>
          )}
          {sourceLang && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t("post.translatedFrom", { lang: t(`language.${sourceLang}`) })}
            </p>
          )}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setShowTranslated(false); }}
            className={buttonClassName ?? "text-primary text-sm hover:underline mt-0.5"}
          >
            {t("post.showOriginal")}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={handleTranslate}
          disabled={loading}
          className={buttonClassName ?? "text-primary text-sm hover:underline mt-0.5 disabled:opacity-50"}
        >
          {loading ? t("post.translating") : t("post.translate")}
        </button>
      )}
      {failed && <p className="text-xs text-destructive mt-0.5">{t("post.translateFailed")}</p>}
    </div>
  );
}
