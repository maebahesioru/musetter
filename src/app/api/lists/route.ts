import { listLimit } from "@/lib/models/shop";
import { act, api, cap, need, page, rows, saveDb, self, must } from "@/lib/open";
import { getViewerId, openSql } from "@/lib/privacy";
import { validateId } from "@/lib/queryParams";

const SELECT =
    "SELECT l.id, l.name, l.description, l.is_private, l.user_id, l.created_at, u.username, u.display_name, u.avatar_url, (SELECT COUNT(*) FROM list_members WHERE list_id = l.id) as member_count, ",
  FROM = " FROM lists l JOIN users u ON l.user_id = u.id WHERE ";

export const GET = api(
  "Get lists error:",
  async (r, _, q) => {
    const id = validateId(q.get("userId") ?? "");
    if (q.get("type") === "discover")
      return rows(
        `${SELECT}(SELECT COUNT(*) FROM list_followers WHERE list_id = l.id) as follower_count${FROM}l.is_private = 0 AND COALESCE(u.is_suspended, 0) = 0 AND l.user_id != ? AND ${openSql("u", await getViewerId(r))} ORDER BY follower_count DESC, l.created_at DESC, l.id DESC LIMIT ? OFFSET ?`,
        id ?? 0,
        ...page(q, 10, 100),
      ).map((l) => ({ ...l, is_private: false }));
    need(id, "userId is required");
    await self(r, id);
    return rows(
      `${SELECT}(SELECT COUNT(*) FROM list_pins WHERE list_id = l.id AND user_id = ?1) as is_pinned${FROM}l.user_id = ?1 ORDER BY is_pinned DESC, l.created_at DESC, l.id DESC LIMIT ?2 OFFSET ?3`,
      id,
      ...page(q, 1000, 1000),
    ).map((l) => ({ ...l, is_private: l.is_private === 1, is_pinned: l.is_pinned > 0 }));
  },
  "Failed to get lists",
);

export const POST = act(
  "Create list error:",
  (u, { name, description, isPrivate }) => {
    cap(
      `list-create:${u}`,
      10,
      "リストの作成が多すぎます。しばらく待ってから再試行してください。",
      60,
    );
    const max = listLimit(u);
    need(typeof name === "string" && name.trim(), "name is required");
    need(description == null || typeof description === "string", "Invalid description");
    need(isPrivate === undefined || typeof isPrivate === "boolean", "Invalid isPrivate");
    need(
      must("SELECT COUNT(*) FROM lists WHERE user_id = ?", u) < max,
      `リストは${max}件まで作成できます。不要なリストを削除してください。`,
    );
    const listId = must(
      "INSERT INTO lists (user_id, name, description, is_private) VALUES (?, ?, ?, ?) RETURNING id",
      u,
      name.trim().slice(0, 25),
      description?.slice(0, 100) || null,
      isPrivate ? 1 : 0,
    );
    saveDb();
    return { success: true, listId };
  },
  "Failed to create list",
);
