// 翻訳プロバイダ抽象化（サーバー専用）。
// 選定調査の結果で差し替えられるよう、プロバイダは配列で順に試す形にする。
// 現在: Google Translate gtx（キー不要・自動判定あり）→ MyMemory（キー不要・日次枠あり）

import type { Locale } from "@/lib/i18n";

export interface TranslateResult {
  translatedText: string;
  detectedSource: string | null;
  provider: string;
}

interface Provider {
  name: string;
  translate(text: string, target: Locale, source: Locale | null): Promise<TranslateResult | null>;
}

const GOOGLE_LANG: Record<Locale, string> = {
  ja: "ja", en: "en", zh: "zh-CN", ko: "ko", es: "es", fr: "fr", de: "de", pt: "pt",
};
const MYMEMORY_LANG: Record<Locale, string> = {
  ja: "ja", en: "en", zh: "zh-CN", ko: "ko", es: "es", fr: "fr", de: "de", pt: "pt",
};

async function fetchWithTimeout(url: string, init: RequestInit, ms = 10000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

const googleGtx: Provider = {
  name: "google-gtx",
  async translate(text, target, source) {
    const params = new URLSearchParams({
      client: "gtx",
      sl: source ? GOOGLE_LANG[source] : "auto",
      tl: GOOGLE_LANG[target],
      dt: "t",
      q: text,
    });
    const res = await fetchWithTimeout(
      `https://translate.googleapis.com/translate_a/single?${params}`,
      { headers: { "User-Agent": "Mozilla/5.0" } },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
    const translated = (data[0] as unknown[])
      .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
      .join("");
    if (!translated) return null;
    return {
      translatedText: translated,
      detectedSource: typeof data[2] === "string" ? data[2] : null,
      provider: "google-gtx",
    };
  },
};

const myMemory: Provider = {
  name: "mymemory",
  async translate(text, target, source) {
    if (!source || source === target) return null;
    const params = new URLSearchParams({
      q: text.slice(0, 500),
      langpair: `${MYMEMORY_LANG[source]}|${MYMEMORY_LANG[target]}`,
    });
    const email = process.env.MYMEMORY_EMAIL;
    if (email) params.set("de", email);
    const res = await fetchWithTimeout(`https://api.mymemory.translated.net/get?${params}`, {});
    if (!res.ok) return null;
    const data = (await res.json()) as {
      responseStatus?: number;
      responseData?: { translatedText?: string };
    };
    const translated = data.responseData?.translatedText;
    if (!translated || data.responseStatus !== 200 || translated.startsWith("MYMEMORY WARNING")) {
      return null;
    }
    return { translatedText: translated, detectedSource: source, provider: "mymemory" };
  },
};

const PROVIDERS: Provider[] = [googleGtx, myMemory];

export async function translateText(
  text: string,
  target: Locale,
  source: Locale | null,
): Promise<TranslateResult | null> {
  for (const provider of PROVIDERS) {
    try {
      const result = await provider.translate(text, target, source);
      if (result) return result;
    } catch {
      /* 次のプロバイダへ */
    }
  }
  return null;
}
