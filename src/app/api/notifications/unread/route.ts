import { NextRequest, NextResponse } from "next/server";
import { getUnreadCount } from "@/lib/models/notification";
import { verifyAccessToken } from "@/lib/middleware/auth";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("userId");

  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  // 未読数は本人しか見られない。
  // 以前は未認証でも userId を指定すれば任意ユーザーの未読数が取れた（存在オラクル）。
  // サイドバーはログイン時に発行される HttpOnly Cookie の accessToken で認証されるため、
  // 認証必須にしても表示は壊れない。
  const authUser = await verifyAccessToken(request);
  if (!authUser) {
    return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
  }

  if (authUser.userId !== parseInt(userId)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const count = await getUnreadCount(parseInt(userId));
    return NextResponse.json({ count });
  } catch (error) {
    console.error("Failed to get unread count:", error);
    return NextResponse.json({ error: "Failed to get unread count" }, { status: 500 });
  }
}
