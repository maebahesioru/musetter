import { NextRequest, NextResponse } from "next/server";
import { verifyAccessToken } from "./auth";

/**
 * 状態変更APIで「ボディ/クエリで申告された userId」が本人かどうかを検証する。
 * トークン（Authorization ヘッダ or HttpOnly Cookie）から復元したIDと一致しない場合は拒否する。
 * 一致すれば null を返す（呼び出し側はそのまま続行）。
 */
export async function requireSelf(
  request: NextRequest,
  claimedUserId: unknown
): Promise<NextResponse | null> {
  const authUser = await verifyAccessToken(request);
  if (!authUser) {
    return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
  }
  const claimed = Number(claimedUserId);
  if (!Number.isFinite(claimed) || claimed !== authUser.userId) {
    return NextResponse.json(
      { error: "他のユーザーとして操作することはできません" },
      { status: 403 }
    );
  }
  return null;
}
