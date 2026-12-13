import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

// メンテナンスモード状態を取得（認証不要）
export async function GET() {
  try {
    const db = await getDb();
    
    const result = db.exec(
      "SELECT value FROM system_settings WHERE key = 'maintenance_mode'"
    );
    
    const isMaintenanceMode = result[0]?.values[0]?.[0] === "true";
    
    return NextResponse.json({ maintenance: isMaintenanceMode });
  } catch {
    return NextResponse.json({ maintenance: false });
  }
}
