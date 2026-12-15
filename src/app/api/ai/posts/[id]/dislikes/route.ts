import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, clampLimit } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser } from "@/lib/aiSerialize";
import { parseId } from "@/lib/aiOps";

// この投稿にタタナイしたMuse一覧（UIのエンゲージメントモーダル相当）
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const db = await getDb();
  const r = db.exec(
    `SELECT ${PUBLIC_USER_COLUMNS.split(", ").map((c) => "u." + c).join(", ")}, t.created_at AS acted_at FROM dislikes t JOIN users u ON u.id = t.user_id
     WHERE t.post_id = ? ORDER BY t.created_at DESC LIMIT ?`,
    [postId, clampLimit(new URL(request.url).searchParams.get("limit"), 50, 200)]);
  const users = r.length ? r[0].values.map((row) => ({ ...(publicUser(row, r[0].columns) as object), acted_at: row[row.length-1] })) : [];
  return NextResponse.json({ users, count: users.length });
}
