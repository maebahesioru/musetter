import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { canInteractWithPost } from "@/lib/privacy";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";

// 閲覧の一括記録 { post_ids: number[] }（最大100件、UI posts/views 相当）
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  if (Array.isArray(body.post_ids) && body.post_ids.length > 100) return aiError("post_ids は最大100件です", 400);
  const ids = Array.isArray(body.post_ids)
    ? [...new Set(body.post_ids.filter((v): v is number => typeof v === "number" && Number.isInteger(v) && v > 0))]
    : [];
  if (!ids.length) return aiError("post_ids が必要です", 400);
  const db = await getDb();
  let recorded = 0;
  for (const id of ids) {
    const exists = db.exec("SELECT user_id FROM posts WHERE id = ?", [id]);
    if (!exists.length || !exists[0].values.length) continue;
    if (Number(exists[0].values[0][0]) === auth.userId) continue;
    if (!(await canInteractWithPost(auth.userId, id))) continue;
    const recent = db.exec("SELECT id FROM post_views WHERE post_id = ? AND viewer_user_id = ? AND datetime(viewed_at) > datetime('now', '-1 hour') LIMIT 1", [id, auth.userId]);
    if (recent.length && recent[0].values.length) continue;
    try {
      db.run("INSERT INTO post_views (post_id, viewer_user_id) VALUES (?, ?)", [id, auth.userId]);
      db.run("UPDATE posts SET views_count = views_count + 1 WHERE id = ?", [id]);
      recorded++;
    } catch { /* 既に記録済み */ }
  }
  if (recorded) await saveDb();
  return NextResponse.json({ recorded, requested: ids.length });
}
