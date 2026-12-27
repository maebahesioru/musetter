import { getClientIp } from "@/lib/auth";
import { api, did, limit, page, rows } from "@/lib/open";
import { getViewerId, openSql } from "@/lib/privacy";
import { escapeLikePattern } from "@/lib/searchText";

export const GET = api(
  "Search error:",
  async (r, _, q) => {
    const raw = q.get("q"),
      type = q.get("type"),
      conds: [string, string | number][] = [];
    if (!raw?.trim()) return { posts: [], users: [] };
    limit(
      `search:${getClientIp(r)}`,
      30,
      "検索が多すぎます。しばらく待ってから再試行してください。",
    );
    const f: { from?: string; faves?: string; since?: string; until?: string } = {},
      text = raw
        .replace(/(?:^|\s)(from|min_faves|since|until):(\S+)/gi, (_m, k: string, v: string) => {
          const key = k.toLowerCase(),
            day = /^\d{4}-\d{2}-\d{2}$/.test(v);
          if (key === "from") f.from = v.replace(/^@/, "").toLowerCase();
          if (key === "min_faves" && parseInt(v, 10) > 0) f.faves = v;
          if (day && (key === "since" || key === "until")) f[key] = v;
          return " ";
        })
        .replace(/\s+/g, " ")
        .trim(),
      like = `%${escapeLikePattern(text)}%`;
    if (text) conds.push(["p.content LIKE ? ESCAPE '\\'", like]);
    if (f.from) conds.push(["u.username = ?", f.from]);
    if (f.faves) conds.push(["p.likes_count >= ?", parseInt(f.faves, 10)]);
    if (f.since) conds.push(["p.created_at >= ?", f.since]);
    if (f.until) conds.push(["p.created_at <= ?", f.until + " 23:59:59"]);
    if (!conds.length) return { posts: [], users: [] };
    const v = await getViewerId(r),
      open = (u: string) =>
        `COALESCE(${u}.is_suspended, 0) = 0 AND ${openSql(u, v)} AND ${u}.id NOT IN (SELECT muted_user_id FROM user_mutes WHERE user_id = ${v ?? -1})`;
    const users = text
      ? rows(
          `SELECT id, username, display_name, avatar_url, bio FROM users WHERE (LOWER(username) LIKE ?1 ESCAPE '\\' OR LOWER(display_name) LIKE ?1 ESCAPE '\\' OR LOWER(bio) LIKE ?1 ESCAPE '\\') AND ${open("users")} ORDER BY id ASC LIMIT ?2 OFFSET ?3`,
          like.toLowerCase(),
          ...page(q, 5, 50, "users_"),
        )
      : [];
    return {
      posts: rows(
        `SELECT p.id, p.user_id, p.content, p.image_url, p.image_alt, p.likes_count, p.comments_count, p.views_count, p.retweets_count, p.created_at, u.username, u.display_name, u.avatar_url FROM posts p JOIN users u ON p.user_id = u.id WHERE (p.is_published = 1 OR p.is_published IS NULL)${conds.map((c) => " AND " + c[0]).join("")}${type === "media" ? " AND p.image_url IS NOT NULL AND p.image_url != ''" : ""} AND ${open("u")} ORDER BY ${type === "latest" ? "" : "(p.likes_count + p.retweets_count + p.comments_count) DESC, "}p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`,
        ...conds.map((c) => c[1]),
        ...page(q, 50, 100),
      ).map((p) =>
        v
          ? {
              ...p,
              isLiked: did(v, "like", p.id),
              isBookmarked: did(v, "bookmark", p.id),
              isRetweeted: did(v, "retweet", p.id),
            }
          : p,
      ),
      users,
    };
  },
  "Search failed",
);
