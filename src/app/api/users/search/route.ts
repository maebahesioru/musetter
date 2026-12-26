import { getClientIp } from "@/lib/auth";
import { api, limit, page, rows } from "@/lib/open";
import { getViewerId, openSql } from "@/lib/privacy";
import { escapeLikePattern } from "@/lib/searchText";

export const GET = api(
  "User search error:",
  async (r, _, q) => {
    limit(
      `usersearch:${getClientIp(r)}`,
      30,
      "検索が多すぎます。しばらく待ってから再試行してください。",
    );
    const query = q.get("q")?.toLowerCase(),
      v = await getViewerId(r);
    return query
      ? rows(
          `SELECT id, username, display_name, avatar_url FROM users WHERE (LOWER(username) LIKE '%' || ?1 || '%' ESCAPE '\\' OR LOWER(display_name) LIKE '%' || ?1 || '%' ESCAPE '\\') AND (COALESCE(is_suspended, 0) = 0 OR id = ${v ?? -1}) AND ${openSql("users", v)} ORDER BY CASE WHEN LOWER(username) = ?2 THEN 0 WHEN LOWER(username) LIKE ?1 || '%' ESCAPE '\\' THEN 1 ELSE 2 END, username, id LIMIT ?3 OFFSET ?4`,
          escapeLikePattern(query),
          query,
          Math.min(Math.max(parseInt(q.get("limit") || "5") || 5, 1), 50),
          page(q, 1, 1)[1],
        )
      : [];
  },
  "Search failed",
);
