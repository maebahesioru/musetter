import { invalidateUnreadCache } from "@/lib/models/notification";
import {
  act,
  api,
  me,
  need,
  ok,
  rows,
  run,
  val,
  type Cols,
  type Tables,
  num,
  type In,
} from "@/lib/open";
import { canInteractWithPost, canViewUserContent } from "@/lib/privacy";
import { parseBoundedInt } from "@/lib/queryParams";
import { parseDbDate } from "@/lib/utils/date";

type Actor = Cols<"users", "id" | "username" | "display_name" | "avatar_url">;
type Item = Tables["notifications"] & {
  actor_username: string;
  actor_display_name: string;
  actor_avatar_url: string | null;
  post_content: string | null;
  comment_content: string | null;
  comment_user_id: number | null;
  grouped_actors?: Actor[];
  grouped_count?: number;
};
export const GET = api(
  "Failed to fetch notifications:",
  async (r, _, q) => {
    const { userId: u } = await me(r),
      limit = parseBoundedInt(q.get("limit"), 50, 1, 100);
    need(parseInt(q.get("userId") ?? "") === u, "Unauthorized", 403);
    const list = rows(
        "SELECT n.*, u.username as actor_username, u.display_name as actor_display_name, u.avatar_url as actor_avatar_url, p.content as post_content, c.content as comment_content, c.user_id as comment_user_id FROM notifications n JOIN users u ON n.actor_id = u.id LEFT JOIN posts p ON n.post_id = p.id LEFT JOIN comments c ON n.comment_id = c.id WHERE n.user_id = ? AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = n.user_id AND b.blocked_user_id = n.actor_id) OR (b.user_id = n.actor_id AND b.blocked_user_id = n.user_id)) ORDER BY n.created_at DESC, n.id DESC LIMIT ? OFFSET ?",
        u,
        limit,
        (parseBoundedInt(q.get("page"), 1, 1, 100000) - 1) * limit,
      ),
      out: Item[] = [],
      groups = new Map<string, Item>();
    for (const n of list) {
      if (n.post_id && !canInteractWithPost(u, n.post_id))
        n.post_content = n.comment_content = null;
      if (n.comment_user_id && !canViewUserContent(u, n.comment_user_id)) n.comment_content = null;
    }
    if (q.get("grouped") !== "true") return list;
    const actor = (n: Item): Actor => ({
        id: n.actor_id,
        username: n.actor_username,
        display_name: n.actor_display_name,
        avatar_url: n.actor_avatar_url,
      }),
      time = (n: Item) => parseDbDate(n.created_at).getTime();
    for (const n of list) {
      const key = `${n.type}-${n.post_id}`,
        g = n.type === "follow" ? undefined : groups.get(key);
      if (!g) {
        out.push(n);
        groups.set(key, n);
        continue;
      }
      g.grouped_actors ??= [actor(g)];
      g.grouped_count ??= 1;
      if (!g.grouped_actors.some((a) => a.id === n.actor_id)) {
        g.grouped_actors.push(actor(n));
        g.grouped_count++;
      }
      if (time(n) > time(g)) g.created_at = n.created_at;
      if (n.is_read === 0) g.is_read = 0;
    }
    return out;
  },
  "Failed to fetch notifications",
);

export const PATCH = act(
  "Failed to mark notifications as read:",
  (u, { notificationId: given }: In<"notificationId">) => {
    const id = num(given) || null;
    need(!given || (id && id > 0), "Invalid notification ID");
    need(
      !id || val("SELECT 1 FROM notifications WHERE id = ? AND user_id = ?", id, u),
      "Notification not found",
      404,
    );
    run(
      "UPDATE notifications SET is_read = 1 WHERE user_id = ?" + (id ? " AND id = ?" : ""),
      u,
      ...(id ? [id] : []),
    );
    invalidateUnreadCache(u);
    return ok();
  },
  "Failed to update notifications",
);
