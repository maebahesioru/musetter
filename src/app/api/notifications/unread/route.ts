import { getUnreadCount } from "@/lib/models/notification";
import { api, me, need } from "@/lib/open";

export const GET = api(
  "Failed to get unread count:",
  async (r, _, q) => {
    const id = q.get("userId");
    need(id, "userId is required");
    const { userId } = await me(r);
    need(userId === parseInt(id), "Unauthorized", 403);
    return { count: getUnreadCount(userId) };
  },
  "Failed to get unread count",
);
