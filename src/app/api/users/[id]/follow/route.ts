import { verifyAccessToken } from "@/lib/auth";
import { follow, requestFollow } from "@/lib/models/follow";
import { createNotification } from "@/lib/models/notification";
import { rewardFollow } from "@/lib/models/wallet";
import { act, api, busy, csrf, fail, need, val } from "@/lib/open";
import {
  getViewerId,
  isBlockedBetween,
  isFollowing,
  isPrivateUser,
  isSuspendedUser,
} from "@/lib/privacy";
import { hit } from "@/lib/rateLimit";

import { idOf, stats } from "../profile";

export const GET = api(
  "Failed to get follow status:",
  async (r, p) => {
    const id = idOf(p),
      v = (await getViewerId(r)) ?? 0;
    return { ...stats(id), isFollowing: isFollowing(v, id), isFollowedBy: isFollowing(id, v) };
  },
  "Failed to get follow status",
);

export const POST = api(
  "Failed to follow user:",
  async (r, p) => {
    csrf(r);
    const u: number = (await verifyAccessToken(r))?.userId;
    if (!u) {
      console.log("Follow API: 認証失敗 - トークンなしまたは無効");
      fail("認証が必要です", 401);
    }
    const id = idOf(p);
    if (hit(`follow:${u}`, 30)) {
      console.log("Follow API: レート制限 - userId:", u);
      fail(busy, 429);
    }
    need(val("SELECT 1 FROM users WHERE id = ?", id), "User not found", 404);
    need(u !== id, "自分自身をフォローすることはできません");
    need(!isSuspendedUser(id), "User not found", 404);
    need(!isBlockedBetween(u, id), "ブロック関係にあるためフォローできません", 403);
    if (isPrivateUser(id)) {
      const sent = requestFollow(u, id, true);
      if (sent) createNotification(id, u, "follow");
      return {
        success: true,
        status: "pending",
        isFollowing: false,
        message: sent ? "フォローリクエストを送信しました" : "既にフォローリクエストを送信済みです",
      };
    }
    const result = follow(u, id, true);
    console.log("Follow API: followUser result:", result, "follower:", u, "target:", id);
    if (result) {
      createNotification(id, u, "follow");
      rewardFollow(u, id);
    }
    return {
      success: true,
      ...stats(id),
      isFollowing: true,
      ...(result ? {} : { message: "既にフォロー済みです" }),
    };
  },
  "フォロー処理に失敗しました",
);

export const DELETE = act(
  "Failed to unfollow user:",
  (u, _, { p }) => {
    const id = idOf(p);
    follow(u, id, false);
    requestFollow(u, id, false);
    return { success: true, ...stats(id), isFollowing: false };
  },
  "Failed to unfollow user",
);
