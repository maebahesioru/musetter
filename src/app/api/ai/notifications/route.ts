import { ai, marks, page, read, rows, run, saveDb, type In } from "@/lib/ai";
import { getUnreadCount, invalidateUnreadCache } from "@/lib/models/notification";
import { canInteractWithPost, canViewUserContent } from "@/lib/privacy";
import { parseBoolQuery } from "@/lib/queryParams";

export const GET = read(120, (u, q) => {
  const [limit, offset] = page(q, 30, 100),
    types = (q.get("type") || "")
      .split(",")
      .map((t) => t.trim())
      .filter((t) => /^[a-z_]+$/.test(t))
      .slice(0, 10),
    seen = new Map<number, boolean>();
  const found = rows(
    `SELECT n.id, n.type, n.post_id, n.comment_id, n.is_read, n.created_at, n.data, u.id AS actor_id, u.username AS actor_username, u.display_name AS actor_display_name, u.avatar_url AS actor_avatar_url, p.content AS post_content, c.content AS comment_content, c.user_id AS comment_user_id FROM notifications n JOIN users u ON u.id = n.actor_id LEFT JOIN posts p ON p.id = n.post_id LEFT JOIN comments c ON c.id = n.comment_id WHERE n.user_id = ? ${parseBoolQuery(q.get("unread_only")) ? "AND n.is_read = 0" : ""} ${types.length ? `AND n.type IN (${marks(types)})` : ""} AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = n.user_id AND b.blocked_user_id = n.actor_id) OR (b.user_id = n.actor_id AND b.blocked_user_id = n.user_id)) ORDER BY n.created_at DESC, n.id DESC LIMIT ? OFFSET ?`,
    u,
    ...types,
    limit,
    offset,
  );
  type Item = Omit<(typeof found)[number], "data" | "comment_user_id"> & {
    data: unknown;
    comment_user_id?: number | null;
  };
  const notifications: Item[] = found;
  for (const n of notifications) {
    if (typeof n.data === "string")
      try {
        n.data = JSON.parse(n.data);
      } catch {
        n.data = null;
      }
    if (n.post_id) {
      if (!seen.has(n.post_id)) seen.set(n.post_id, canInteractWithPost(u, n.post_id));
      if (!seen.get(n.post_id)) n.post_content = n.comment_content = null;
    }
    if (n.comment_user_id && !canViewUserContent(u, n.comment_user_id)) n.comment_content = null;
    delete n.comment_user_id;
  }
  const unread_count = getUnreadCount(u),
    groups: Record<string, Item & { count: number; actors: { id: number; username: string }[] }> =
      {};
  if (parseBoolQuery(q.get("grouped")))
    for (const n of notifications) {
      const g = (groups[`${n.type}:${n.post_id ?? ""}:${n.comment_id ?? ""}`] ??= {
        ...n,
        count: 0,
        actors: [],
      });
      g.count++;
      g.actors.push({ id: n.actor_id, username: n.actor_username });
    }
  return {
    notifications,
    ...(parseBoolQuery(q.get("grouped")) ? { grouped: Object.values(groups) } : {}),
    unread_count,
    limit,
    offset,
  };
});

export const POST = ai("write", 60, (u, b: In<"ids" | "all">) => {
  const sql = "UPDATE notifications SET is_read = 1 WHERE user_id = ? AND ",
    given: unknown[] = Array.isArray(b.ids) ? b.ids : [],
    ids = given.flatMap((v) => (typeof v === "number" && v > 0 ? v : [])).slice(0, 200);
  if (b.all === true) run(sql + "is_read = 0", u);
  else if (ids.length) run(`${sql}id IN (${marks(ids)})`, u, ...ids);
  saveDb();
  invalidateUnreadCache(u);
  return { unread_count: getUnreadCount(u) };
});
