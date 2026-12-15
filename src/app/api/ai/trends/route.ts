import { NextRequest, NextResponse } from "next/server";
import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { GET as publicTrends } from "@/app/api/trends/route";

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const res = await publicTrends(new NextRequest(new URL("/api/trends", request.url)));
  const data = await res.json();
  // トレンドは最大10件の集計結果。limit/offset はその範囲内のスライス。
  const sp = new URL(request.url).searchParams;
  if (Array.isArray(data) && (sp.has("limit") || sp.has("offset"))) {
    const limit = clampLimit(sp.get("limit"), 10, 10);
    const offset = clampOffset(sp.get("offset"));
    return NextResponse.json(data.slice(offset, offset + limit));
  }
  return NextResponse.json(data);
}
