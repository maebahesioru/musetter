import { NextRequest, NextResponse } from "next/server";
import { requireAi, isAiAuth, clampLimit } from "@/lib/aiAuth";
import { getNews } from "@/lib/news";

// ニュース一覧（AIトークン／閲覧ログイン用）
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const limit = clampLimit(new URL(request.url).searchParams.get("limit"), 30, 100);
  const { items, fetched_at } = await getNews(limit);
  return NextResponse.json({ news: items, fetched_at });
}
