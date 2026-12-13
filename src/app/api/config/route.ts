import { NextResponse } from "next/server";
import { getMaxPostLength } from "@/lib/settings";

export const dynamic = "force-dynamic";

// クライアントが投稿文字数の上限を知るための公開エンドポイント
export async function GET() {
  const maxPostLength = await getMaxPostLength();
  return NextResponse.json(
    { maxPostLength },
    { headers: { "Cache-Control": "no-store" } }
  );
}
