import { useState, type ReactNode } from "react";

import { stop } from "@/components/base";
import { send, json } from "@/lib/apiAuth";
import { useI18n } from "@/lib/context/I18nContext";
import { detectTextLanguage, stripForDetection } from "@/lib/detectLanguage";
import { isLocale, type Locale } from "@/lib/i18n";

export function TranslateText({
  text,
  render,
  className,
  button,
}: {
  text: string;
  render?: (translated: string) => ReactNode;
  className?: string;
  button?: string;
}) {
  const { t, locale } = useI18n(),
    [done, setDone] = useState<{ text: string; lang?: Locale | null }>(),
    [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false),
    detected = detectTextLanguage(text);
  if (detected === locale || !/\p{L}/u.test(stripForDetection(text))) return null;
  const translate = async (e: React.MouseEvent) => {
    stop(e);
    if (done) return setShow(true);
    setBusy(true);
    setFailed(false);
    try {
      const { translatedText, source } = await json<{ translatedText?: string; source?: string }>(
          await send("/api/translate", { text, target: locale }),
        ),
        lang = source?.split("-")[0];
      if (!translatedText) throw new Error("No translation");
      setDone({ text: translatedText, lang: lang && isLocale(lang) ? lang : detected });
      setShow(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={className} data-no-post-nav>
      {show && done ? (
        <>
          {render ? (
            render(done.text)
          ) : (
            <p className="mt-1 text-[15px] text-foreground whitespace-pre-wrap leading-normal break-words">
              {done.text}
            </p>
          )}
          {done.lang && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t("post.translatedFrom", { lang: t(`language.${done.lang}`) })}
            </p>
          )}
          <button
            type="button"
            onClick={(e) => {
              stop(e);
              setShow(false);
            }}
            className={button ?? "text-primary text-sm hover:underline mt-0.5"}
          >
            {t("post.showOriginal")}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={translate}
          disabled={busy}
          className={button ?? "text-primary text-sm hover:underline mt-0.5 disabled:opacity-50"}
        >
          {t(busy ? "post.translating" : "post.translate")}
        </button>
      )}
      {failed && <p className="text-xs text-destructive mt-0.5">{t("post.translateFailed")}</p>}
    </div>
  );
}
