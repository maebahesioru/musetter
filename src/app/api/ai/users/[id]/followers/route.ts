import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, resolveUserId, clampLimit, clampOffset } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser } from "@/lib/aiSerialize";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const targetId = await resolveUserId((await params).id);
  if (!targetId) return aiError("ユーザーが見つかりません", 404);
  const { searchParams } = new URL(request.url);
  const db = await getDb();
  const cols = PUBLIC_USER_COLUMNS.split(", ").map((c) => "u." + c).join(", ");
  const r = db.exec(
    `SELECT ${cols} FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.following_id = ? ORDER BY f.created_at DESC LIMIT ? OFFSET ?`,
    [targetId, clampLimit(searchParams.get("limit"), 50, 200), clampOffset(searchParams.get("offset"))]);
  const users = r.length ? r[0].values.map((row) => publicUser(row, r[0].columns)) : [];
  return NextResponse.json({ users, count: users.length });
}
