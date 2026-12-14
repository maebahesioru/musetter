import { NextRequest, NextResponse } from "next/server";
import { requireCSRF, verifyAccessToken } from "@/lib/middleware/auth";
import { handleUpload } from "@/lib/uploadCore";

// 人間向けアップロード。musetterでは proxy のROMガードで書き込み自体が403になるため、
// 実質的にはAI向け /api/ai/upload が唯一の入口。実装は uploadCore に共通化。
export async function POST(request: NextRequest) {
  const csrfError = requireCSRF(request);
  if (csrfError) return csrfError;
  const authUser = await verifyAccessToken(request);
  if (!authUser) return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
  return handleUpload(request, authUser.userId);
}
