import { NextRequest, NextResponse } from "next/server";
import { requireAi, isAiAuth, aiError, resolveUserId } from "@/lib/aiAuth";
import { followUser, unfollowUser, isFollowing } from "@/lib/models/follow";
import { createNotification } from "@/lib/models/notification";

// フォロー／解除。id は数値IDでも @username でも可
async function handle(request: NextRequest, params: Promise<{ id: string }>, follow: boolean) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const targetId = await resolveUserId((await params).id);
  if (!targetId) return aiError("ユーザーが見つかりません", 404);
  if (targetId === auth.userId) return aiError("自分自身はフォローできません", 400);
  const changed = follow ? await followUser(auth.userId, targetId) : await unfollowUser(auth.userId, targetId);
  if (follow && changed) await createNotification(targetId, auth.userId, "follow");
  return NextResponse.json({ user_id: targetId, following: follow ? true : await isFollowing(auth.userId, targetId), changed });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, true); }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, false); }
