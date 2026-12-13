import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { parseStrictId } from "@/lib/queryParams";

// ユーザーの認証バッジ状態を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const userId = parseStrictId(id);

    if (userId === null) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    const db = await getDb();
    const result = db.exec(
      `SELECT verification_type, verified_at, expires_at 
       FROM user_verifications 
       WHERE user_id = ? AND (expires_at IS NULL OR datetime(expires_at) > datetime('now'))`,
      [userId]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({
        isVerified: false,
        verificationType: null,
      });
    }

    return NextResponse.json({
      isVerified: true,
      verificationType: result[0].values[0][0],
      verifiedAt: result[0].values[0][1],
      expiresAt: result[0].values[0][2],
    });
  } catch (error) {
    console.error("Get verification status error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
