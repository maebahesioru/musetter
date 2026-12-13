import { NextResponse } from "next/server";

// SNS連携ログインは廃止した（アカウント番号＋パスフレーズ方式のみ）。
// 旧 Google / Discord / X の OAuth フロー（PKCE 含む）は 2026-11 に全撤去。
// UI を消すだけでは直リンクで到達できてしまうため、開始もコールバックも 404 で止める。
export async function GET() {
  return NextResponse.json(
    {
      error:
        "SNS連携ログインは提供していません。アカウント番号とパスフレーズでログインしてください。",
    },
    { status: 404 }
  );
}
