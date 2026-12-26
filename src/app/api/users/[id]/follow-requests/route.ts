import { follow, requestFollow } from "@/lib/models/follow";
import { createNotification } from "@/lib/models/notification";
import { act, api, busy, fail, limit, need, one, rows, run, saveDb, val } from "@/lib/open";
import { isBlockedBetween, isPrivateUser, isSuspendedUser } from "@/lib/privacy";

import { idOf, own } from "../profile";

export const GET = api(
  "Failed to get follow requests:",
  async (r, p) =>
    rows(
      "SELECT id, requester_id, created_at FROM follow_requests WHERE target_id = ? AND status = 'pending' ORDER BY created_at DESC",
      await own(r, p),
    ).flatMap((x) => {
      const user = one(
        "SELECT id, username, display_name, avatar_url, bio FROM users WHERE id = ?",
        x.requester_id,
      );
      return user ? { ...x, user } : [];
    }),
  "Failed to get follow requests",
);

export const POST = act(
  "Failed to send follow request:",
  (u, _, { p }) => {
    const id = idOf(p);
    limit(`follow:${u}`, 30, busy);
    need(u !== id, "自分自身をフォローすることはできません");
    need(
      val("SELECT 1 FROM users WHERE id = ?", id) && !isSuspendedUser(id),
      "User not found",
      404,
    );
    need(!isBlockedBetween(u, id), "ブロック関係にあるためフォローできません", 403);
    const pending = isPrivateUser(id);
    (pending ? requestFollow : follow)(u, id, true);
    createNotification(id, u, "follow");
    return { success: true, status: pending ? "pending" : "following" };
  },
  "フォローリクエストの処理に失敗しました",
);

export const PATCH = act(
  "Failed to process follow request:",
  (u, { requesterId: by, action }, { p }) => {
    need(u === idOf(p), "Unauthorized", 403);
    need(by && action, "Requester ID and action are required");
    need(by > 0 && typeof by === "number", "Invalid requester ID");
    if (action === "reject") {
      requestFollow(by, u, false);
      return { success: true, action: "rejected" };
    }
    need(action === "approve", "Invalid action");
    const missing = "保留中のフォローリクエストが見つかりません";
    need(
      val(
        "DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ? AND status = 'pending' RETURNING 1",
        by,
        u,
      ),
      missing,
      404,
    );
    try {
      run("INSERT INTO follows (follower_id, following_id) VALUES (?, ?)", by, u);
    } catch {
      saveDb();
      fail(missing, 404);
    }
    saveDb();
    createNotification(by, u, "follow");
    return { success: true, action: "approved" };
  },
  "Failed to process follow request",
);
