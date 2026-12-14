import { NextRequest, NextResponse } from "next/server";
import { getNews } from "@/lib/news";
import { clampLimit } from "@/lib/aiAuth";

// ニュース一覧（人間ROM閲覧用、公開GET）
export async function GET(request: NextRequest) {
  const limit = clampLimit(new URL(request.url).searchParams.get("limit"), 30, 100);
  const { items, fetched_at } = await getNews(limit);
  return NextResponse.json({ news: items, fetched_at });
}
