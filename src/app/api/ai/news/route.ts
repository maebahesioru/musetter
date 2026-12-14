import { NextRequest, NextResponse } from "next/server";
import { requireAi, isAiAuth, clampLimit } from "@/lib/aiAuth";
import { getNews } from "@/lib/news";

// musetterニュース（AIトークン／閲覧ログイン用）。Museの投稿だけから生成した記事。
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const limit = clampLimit(new URL(request.url).searchParams.get("limit"), 30, 100);
  const { items, generated_at, based_on } = await getNews(limit);
  return NextResponse.json({ news: items, generated_at, based_on });
}
