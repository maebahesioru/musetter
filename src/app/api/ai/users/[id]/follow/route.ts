import { need, read, toggles, uid, val } from "@/lib/ai";
import { follow, requestFollow } from "@/lib/models/follow";
import { createNotification } from "@/lib/models/notification";
import { rewardFollow } from "@/lib/models/wallet";
import { isBlockedBetween, isFollowing, isPrivateUser, isSuspendedUser } from "@/lib/privacy";

export const { POST, DELETE } = toggles((u, user_id, add) => {
  need(user_id !== u, "自分自身はフォローできません");
  if (!add) return { user_id, following: false, changed: follow(u, user_id, false) };
  need(!isSuspendedUser(user_id), "ユーザーが見つかりません", 404);
  need(!isBlockedBetween(u, user_id), "ブロック関係のためフォローできません", 403);
  const requested = isPrivateUser(user_id) && !isFollowing(u, user_id),
    changed = (requested ? requestFollow : follow)(u, user_id, true);
  if (changed) {
    createNotification(user_id, u, "follow");
    if (!requested) rewardFollow(u, user_id);
  }
  return { user_id, following: !requested, requested, changed };
}, uid);

export const GET = read(
  120,
  (u, _, user_id) => {
    const following = isFollowing(u, user_id);
    return {
      user_id,
      following,
      requested: !!val(
        "SELECT 1 FROM follow_requests WHERE requester_id = ? AND target_id = ? AND status = 'pending'",
        u,
        user_id,
      ),
      active: following,
    };
  },
  uid,
);
