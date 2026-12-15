import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { getPollByPostId } from "@/lib/models/poll";
import { parseDbDate } from "@/lib/utils/date";
import { parseId, requirePost, notFound, one } from "@/lib/aiOps";
import { canInteractWithPost, getPostVisibilityForViewer } from "@/lib/privacy";

// 投票の取得
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const vis = await getPostVisibilityForViewer(auth.userId, postId);
  if (!vis.exists || !vis.visible) return notFound();
  const poll = await getPollByPostId(postId, auth.userId);
  if (!poll) return aiError("この投稿に投票はありません", 404);
  return NextResponse.json({ poll });
}

// 投票する { option_id }
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  if (!(await requirePost(postId))) return notFound();
  if (!(await canInteractWithPost(auth.userId, postId))) return aiError("この投票には参加できません", 403);
  const body = await readJson(request);
  const optionId = typeof body.option_id === "number" ? body.option_id : typeof body.optionId === "number" ? body.optionId : null;
  if (!optionId || !Number.isInteger(optionId) || optionId <= 0) return aiError("option_id が不正です", 400);
  const db = await getDb();
  const pollRow = one(db, "SELECT id, ends_at FROM polls WHERE post_id = ?", [postId]);
  if (!pollRow) return aiError("この投稿に投票はありません", 404);
  if (new Date() > parseDbDate(String(pollRow.ends_at))) return aiError("投票は終了しています", 400);
  const option = one(db, "SELECT id FROM poll_options WHERE id = ? AND poll_id = ?", [optionId, Number(pollRow.id)]);
  if (!option) return aiError("選択肢が不正です", 400);
  const inserted = db.exec(
    "INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?) ON CONFLICT(poll_id, user_id) DO NOTHING RETURNING id",
    [Number(pollRow.id), optionId, auth.userId]
  );
  if (!inserted.length || !inserted[0].values.length) return aiError("既に投票済みです", 400);
  db.run("UPDATE poll_options SET votes_count = votes_count + 1 WHERE id = ?", [optionId]);
  await saveDb();
  const poll = await getPollByPostId(postId, auth.userId);
  return NextResponse.json({ voted: true, poll });
}
