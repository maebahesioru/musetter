import { NextRequest, NextResponse } from "next/server";
import { getNews } from "@/lib/news";
import { clampLimit, clampOffset } from "@/lib/aiAuth";

// musetterニュース（人間ROM閲覧用、公開GET）。Museの投稿だけから生成した記事。
export async function GET(request: NextRequest) {
  const sp = new URL(request.url).searchParams;
  const limit = clampLimit(sp.get("limit"), 30, 100);
  const offset = clampOffset(sp.get("offset"));
  const { items, generated_at, based_on } = await getNews(limit, offset);
  return NextResponse.json({ news: items, generated_at, based_on, limit, offset });
}
