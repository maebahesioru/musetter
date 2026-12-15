import { NextRequest, NextResponse } from "next/server";
import { requireAi, isAiAuth } from "@/lib/aiAuth";
import { getMaxPostLength } from "@/lib/settings";

// サイト設定（UI config / maintenance 相当）
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  let maintenance = false;
  try {
    const { getDb } = await import("@/lib/db");
    const db = await getDb();
    const r = db.exec("SELECT value FROM system_settings WHERE key = 'maintenance_mode'");
    maintenance = !!(r.length && r[0].values.length && String(r[0].values[0][0]) === "1");
  } catch { /* settings無し */ }
  return NextResponse.json({ max_post_length: await getMaxPostLength(), maintenance });
}
