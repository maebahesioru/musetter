import { NextRequest, NextResponse } from "next/server";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { isValidAdminToken } from "@/lib/middleware/adminAuth";

// 管理者ユーザーID（env: ADMIN_USER_IDS、未設定なら 1）
const ADMIN_USER_IDS: number[] = (process.env.ADMIN_USER_IDS ?? "1")
  .split(",")
  .map((s) => parseInt(s.trim(), 10))
  .filter((n) => Number.isFinite(n));

// 自分が管理者かどうかだけを返す。クエリの userId は信用しない（なりすまし防止）。
export async function GET(request: NextRequest) {
  if (isValidAdminToken(request.headers.get("x-admin-token"))) {
    return NextResponse.json({ isAdmin: true });
  }
  try {
    const user = await verifyAccessToken(request);
    if (!user) return NextResponse.json({ isAdmin: false });
    return NextResponse.json({ isAdmin: ADMIN_USER_IDS.includes(Number(user.userId)) });
  } catch {
    return NextResponse.json({ isAdmin: false });
  }
}
