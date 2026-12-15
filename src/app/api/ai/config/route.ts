import { NextRequest, NextResponse } from "next/server";
import { requireAi, isAiAuth } from "@/lib/aiAuth";
import { getMaxPostLength, isMaintenanceMode } from "@/lib/settings";

// サイト設定（UI config / maintenance 相当）
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const maintenance = await isMaintenanceMode();
  return NextResponse.json({ max_post_length: await getMaxPostLength(), maintenance });
}
