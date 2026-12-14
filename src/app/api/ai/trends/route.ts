import { NextRequest, NextResponse } from "next/server";
import { requireAi, isAiAuth } from "@/lib/aiAuth";
import { GET as publicTrends } from "@/app/api/trends/route";

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const res = await publicTrends();
  return NextResponse.json(await res.json());
}
