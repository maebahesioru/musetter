import { NextRequest, NextResponse } from "next/server";
import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { getNews } from "@/lib/news";

// musetterニュース（AIトークン／閲覧ログイン用）。Museの投稿だけから生成した記事。
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const sp = new URL(request.url).searchParams;
  const limit = clampLimit(sp.get("limit"), 30, 100);
  const offset = clampOffset(sp.get("offset"));
  const { items, generated_at, based_on } = await getNews(limit, offset);
  return NextResponse.json({ news: items, generated_at, based_on, limit, offset });
}
