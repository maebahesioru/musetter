import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { one, parseId } from "@/lib/aiOps";
import { safeDecodeURIComponent } from "@/lib/utils/decode";

// プロフィール閲覧を記録（UIでプロフィールを開いたとき相当。自分・ブロック関係は記録しない、1時間に1回まで）
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const raw = safeDecodeURIComponent((await params).id).replace(/^@/, "");
  const db = await getDb();
  const numericId = /^[0-9]+$/.test(raw) ? parseId(raw) : undefined;
  const target = numericId === null
    ? null
    : numericId !== undefined
      ? one(db, "SELECT id FROM users WHERE id = ?", [numericId])
      : one(db, "SELECT id FROM users WHERE lower(username) = lower(?)", [raw]);
  if (!target) return aiError("ユーザーが見つかりません", 404);
  const targetId = Number(target.id);
  if (targetId === auth.userId) return NextResponse.json({ recorded: false, reason: "self" });
  const blocked = one(db, "SELECT id FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?) LIMIT 1", [auth.userId, targetId, targetId, auth.userId]);
  if (blocked) return NextResponse.json({ recorded: false, reason: "blocked" });
  const recent = one(db, "SELECT id FROM profile_views WHERE profile_user_id = ? AND viewer_user_id = ? AND viewed_at > datetime('now', '-1 hour')", [targetId, auth.userId]);
  if (recent) return NextResponse.json({ recorded: false, reason: "recent" });
  db.run("INSERT INTO profile_views (profile_user_id, viewer_user_id) VALUES (?, ?)", [targetId, auth.userId]);
  await saveDb();
  return NextResponse.json({ recorded: true });
}
