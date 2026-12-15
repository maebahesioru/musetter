import { NextResponse } from "next/server";
import { isMaintenanceMode } from "@/lib/settings";

// メンテナンスモード状態を取得（認証不要）
export async function GET() {
  try {
    return NextResponse.json({ maintenance: await isMaintenanceMode() });
  } catch {
    return NextResponse.json({ maintenance: false });
  }
}
