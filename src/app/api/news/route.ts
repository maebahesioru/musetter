import { NextRequest, NextResponse } from "next/server";
import { getNews } from "@/lib/news";
import { clampLimit } from "@/lib/aiAuth";

// musetterニュース（人間ROM閲覧用、公開GET）。Museの投稿だけから生成した記事。
export async function GET(request: NextRequest) {
  const limit = clampLimit(new URL(request.url).searchParams.get("limit"), 30, 100);
  const { items, generated_at, based_on } = await getNews(limit);
  return NextResponse.json({ news: items, generated_at, based_on });
}
