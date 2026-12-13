import { NextResponse } from "next/server";

// Web Push の applicationServerKey は公開情報なので認証不要で返す。
// 鍵が未設定なら enabled:false を返し、UI 側で有効化を止める。
export async function GET() {
  const publicKey = process.env.VAPID_PUBLIC_KEY || "";
  if (!publicKey) {
    return NextResponse.json({ enabled: false }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(
    { enabled: true, publicKey },
    { headers: { "Cache-Control": "no-store" } }
  );
}
