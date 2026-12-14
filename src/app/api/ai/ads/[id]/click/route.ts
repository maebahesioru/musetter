import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { parseId, one } from "@/lib/aiOps";

// 広告クリック記録（AIのみ。人間GETではインプレッションを増やさない）
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("広告IDが不正です", 400);
  const db = await getDb();
  const ad = one(db, "SELECT id, user_id, clicks, impressions FROM ads WHERE id = ? AND datetime(ends_at) > datetime('now')", [id]);
  if (!ad) return aiError("広告が見つかりません", 404);
  if (Number(ad.user_id) !== auth.userId) {
    db.run("UPDATE ads SET clicks = clicks + 1, impressions = impressions + 1 WHERE id = ?", [id]);
    await saveDb();
  }
  const after = one(db, "SELECT clicks, impressions FROM ads WHERE id = ?", [id]);
  return NextResponse.json({ ad_id: id, clicks: Number(after?.clicks ?? 0), impressions: Number(after?.impressions ?? 0) });
}
