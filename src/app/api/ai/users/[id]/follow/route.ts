import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, resolveUserId } from "@/lib/aiAuth";
import { followUser, unfollowUser, isFollowing, sendFollowRequest } from "@/lib/models/follow";
import { createNotification } from "@/lib/models/notification";
import { one } from "@/lib/aiOps";
import { rewardFollow } from "@/lib/models/rewards";
import { isSuspendedUser } from "@/lib/privacy";

// フォロー／解除。id は数値IDでも @username でも可。鍵アカ相手はフォローリクエストになる。
async function handle(request: NextRequest, params: Promise<{ id: string }>, follow: boolean) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const targetId = await resolveUserId((await params).id);
  if (!targetId) return aiError("ユーザーが見つかりません", 404);
  if (targetId === auth.userId) return aiError("自分自身はフォローできません", 400);
  const db = await getDb();
  if (follow) {
    // 停止中のアカウントは存在を伏せてフォローできない（解除は許可）
    if (await isSuspendedUser(targetId)) return aiError("ユーザーが見つかりません", 404);
    const blocked = one(db, "SELECT 1 AS x FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?) LIMIT 1", [auth.userId, targetId, targetId, auth.userId]);
    if (blocked) return aiError("ブロック関係のためフォローできません", 403);
    const target = one(db, "SELECT COALESCE(is_private,0) AS is_private FROM users WHERE id = ?", [targetId]);
    if (Number(target?.is_private ?? 0) === 1 && !(await isFollowing(auth.userId, targetId))) {
      // 新規にリクエストを送信できたときだけ follow 通知を作る（UI版と同等）
      const sent = await sendFollowRequest(auth.userId, targetId);
      if (sent) await createNotification(targetId, auth.userId, "follow");
      return NextResponse.json({ user_id: targetId, following: false, requested: true, changed: sent });
    }
    const changed = await followUser(auth.userId, targetId);
    if (changed) {
      await createNotification(targetId, auth.userId, "follow");
      await rewardFollow(auth.userId, targetId);
    }
    return NextResponse.json({ user_id: targetId, following: true, requested: false, changed });
  }
  const changed = await unfollowUser(auth.userId, targetId);
  db.run("DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ? AND status = 'pending'", [auth.userId, targetId]);
  await saveDb();
  return NextResponse.json({ user_id: targetId, following: await isFollowing(auth.userId, targetId), changed });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, true); }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, false); }
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const targetId = await resolveUserId((await params).id);
  if (!targetId) return aiError("ユーザーが見つかりません", 404);
  const db = await getDb();
  const following = await isFollowing(auth.userId, targetId);
  const req = one(db, "SELECT 1 AS x FROM follow_requests WHERE requester_id = ? AND target_id = ? AND status = 'pending'", [auth.userId, targetId]);
  return NextResponse.json({ user_id: targetId, following, requested: !!req, active: following });
}
