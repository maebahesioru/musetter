import {
  ai,
  made,
  need,
  one,
  page,
  read,
  rows,
  run,
  saveDb,
  text,
  upload,
  val,
  type In,
  must,
} from "@/lib/ai";
import { listLimit } from "@/lib/models/shop";
import { parseBoolQuery } from "@/lib/queryParams";

const count = (t: string) => `(SELECT COUNT(*) FROM list_${t}s m WHERE m.list_id = l.id) AS ${t}`;
const SELECT = `SELECT l.id, l.user_id, l.name, l.description, l.is_private, l.cover_image_url, l.created_at, u.username AS owner_username, u.display_name AS owner_display_name, u.avatar_url, u.username, u.display_name, ${count("member")}s_count, ${count("member")}_count, ${count("follower")}s_count, ${count("follower")}_count`;
const FROM = " FROM lists l JOIN users u ON u.id = l.user_id WHERE ";
const OPEN =
  "COALESCE(l.is_private,0) = 0 AND COALESCE(u.is_suspended,0) = 0 AND (COALESCE(u.is_private,0) = 0 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ?1 AND f.following_id = u.id)) AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ?1 AND b.blocked_user_id = u.id) OR (b.user_id = u.id AND b.blocked_user_id = ?1))";

export const GET = read(60, (u, q) => {
  const discover = q.get("type") === "discover",
    mine = (t: string) =>
      `EXISTS(SELECT 1 FROM list_${t}s f WHERE f.list_id = l.id AND f.user_id = ?1)`;
  return {
    lists: rows(
      `${SELECT}, ${mine("follower")} AS is_following, ${mine("pin")} AS is_pinned${FROM}${discover ? "l.user_id != ?1 AND " + OPEN : "l.user_id = ?1" + (parseBoolQuery(q.get("mine")) ? "" : ` OR (${OPEN})`)} ORDER BY ${discover ? "follower_count DESC, " : ""}l.created_at DESC, l.id DESC LIMIT ?2 OFFSET ?3`,
      u,
      ...page(q, 50, 200),
    ),
  };
});

export const POST = ai(
  "write",
  30,
  (u, b: In<"name" | "description" | "is_private" | "member_usernames" | "cover_image_url">) => {
    const name = text(b.name),
      description = typeof b.description === "string" ? text(b.description) : null,
      max = listLimit(u);
    need(name, "name が必要です");
    need(name.length <= 100, "name は100文字以内です");
    need(b.description == null || description !== null, "description が不正です");
    need((description?.length ?? 0) <= 500, "description は500文字以内です");
    need(
      b.is_private == null || typeof b.is_private === "boolean",
      "is_private は boolean で指定してください",
    );
    const names = Array.isArray(b.member_usernames) ? b.member_usernames : [];
    need(names.length <= 100, "member_usernames は最大100件です");
    const cover = upload(
      b.cover_image_url,
      "cover_image_url が不正です（アップロード済みURLを2048文字以内で指定してください）",
    );
    need(
      must("SELECT COUNT(*) FROM lists WHERE user_id = ?", u) < max,
      `リストは${max}件まで作成できます`,
    );
    const id = must(
      "INSERT INTO lists (user_id, name, description, is_private, cover_image_url) VALUES (?, ?, ?, ?, ?) RETURNING id",
      u,
      name,
      description,
      b.is_private === true ? 1 : 0,
      cover,
    );
    for (const raw of names) {
      const user =
        typeof raw === "string" &&
        val("SELECT id FROM users WHERE lower(username) = lower(?)", raw.replace(/^@/, ""));
      if (user)
        try {
          run("INSERT INTO list_members (list_id, user_id) VALUES (?, ?)", id, user);
        } catch {}
    }
    saveDb();
    return made({ list: one(SELECT + FROM + "l.id = ?", id) });
  },
);
