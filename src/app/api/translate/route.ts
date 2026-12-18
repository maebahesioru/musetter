import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDbSoon } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";
import { isLocale, type Locale } from "@/lib/i18n";
import { detectTextLanguage } from "@/lib/detectLanguage";
import { translateText } from "@/lib/translateProvider";

// 投稿翻訳。クライアントから外部翻訳APIを直接叩かず、ここでプロキシ＋キャッシュする。
// 投稿は公開情報なので認証は必須にしないが、同一オリジン確認とIPレート制限で乱用を防ぐ。
// キャッシュ: translations テーブル（本文ハッシュ×対象言語）。同じ投稿×言語は再取得しない。

const MAX_TEXT_LENGTH = 2000;

function clientIp(request: NextRequest): string {
  const cf = request.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return request.headers.get("x-real-ip") || "unknown";
}

let tableReady: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  if (!tableReady) {
    tableReady = (async () => {
      const db = await getDb();
      db.run(
        "CREATE TABLE IF NOT EXISTS translations (text_hash TEXT NOT NULL, target TEXT NOT NULL, source TEXT, translated TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (text_hash, target))",
      );
    })();
    tableReady.catch(() => { tableReady = null; });
  }
  return tableReady;
}

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    const fetchSite = request.headers.get("sec-fetch-site");
    const sameOrigin =
      fetchSite === "same-origin" || (!!origin && !!host && new URL(origin).host === host);
    if (!sameOrigin) {
      return NextResponse.json({ error: "不正なリクエストです" }, { status: 403 });
    }

    const limit = checkRateLimit(`translate:ip:${clientIp(request)}`, {
      windowMs: 60 * 1000,
      maxRequests: 30,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "翻訳リクエストが多すぎます。少し待ってください。" },
        { status: 429 },
      );
    }

    const body = await readJsonSafe(request);
    const text = typeof body.text === "string" ? body.text.trim() : "";
    const target: Locale | null = isLocale(body.target) ? body.target : null;
    if (!text || text.length > MAX_TEXT_LENGTH || !target) {
      return NextResponse.json({ error: "text / target が不正です" }, { status: 400 });
    }

    const source = detectTextLanguage(text);
    if (source === target) {
      return NextResponse.json({ translatedText: text, source, provider: "none" });
    }

    const hash = createHash("sha256").update(text).digest("hex");
    await ensureTable();
    const db = await getDb();
    const cached = db.exec(
      "SELECT source, translated FROM translations WHERE text_hash = ? AND target = ?",
      [hash, target],
    );
    if (cached.length > 0 && cached[0].values.length > 0) {
      const [cachedSource, translated] = cached[0].values[0];
      return NextResponse.json({
        translatedText: String(translated),
        source: cachedSource ? String(cachedSource) : source,
        provider: "cache",
      });
    }

    const result = await translateText(text, target, source);
    if (!result) {
      return NextResponse.json({ error: "翻訳に失敗しました" }, { status: 502 });
    }

    db.run(
      "INSERT OR REPLACE INTO translations (text_hash, target, source, translated, created_at) VALUES (?, ?, ?, ?, ?)",
      [hash, target, result.detectedSource, result.translatedText, Date.now()],
    );
    void saveDbSoon();

    return NextResponse.json({
      translatedText: result.translatedText,
      source: result.detectedSource,
      provider: result.provider,
    });
  } catch (error) {
    console.error("Translate error:", error);
    return NextResponse.json({ error: "翻訳に失敗しました" }, { status: 500 });
  }
}
