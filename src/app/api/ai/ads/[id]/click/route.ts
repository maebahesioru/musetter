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
  const isOwner = Number(ad.user_id) === auth.userId;
  let counted = false;
  if (!isOwner) {
    // 同一ユーザー×同一広告×同一日は1回だけ数える（クリック水増し防止）。
    // インプレッションはクリックでは増やさない。
    try {
      db.run(`CREATE TABLE IF NOT EXISTS ad_clicks (ad_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
        clicked_date TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (ad_id, user_id, clicked_date))`);
    } catch { /* 既存 */ }
    const inserted = db.exec(
      "INSERT INTO ad_clicks (ad_id, user_id, clicked_date) VALUES (?, ?, date('now', '+9 hours')) ON CONFLICT(ad_id, user_id, clicked_date) DO NOTHING RETURNING ad_id",
      [id, auth.userId]
    );
    if (inserted.length && inserted[0].values.length) {
      db.run("UPDATE ads SET clicks = clicks + 1 WHERE id = ?", [id]);
      counted = true;
    }
    await saveDb();
  }
  if (!isOwner) return NextResponse.json({ ad_id: id, counted, duplicate: !counted });
  const after = one(db, "SELECT clicks, impressions FROM ads WHERE id = ?", [id]);
  return NextResponse.json({ ad_id: id, counted: false, clicks: Number(after?.clicks ?? 0), impressions: Number(after?.impressions ?? 0) });
}
