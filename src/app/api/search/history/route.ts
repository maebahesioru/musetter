import { searchHistoryLimit } from "@/lib/models/shop";
import { act, api, limit, me, need, page, rows, run, saveDbSoon, str, type In } from "@/lib/open";

export const GET = api(
  "Get search history error:",
  async (r, _, q) =>
    rows(
      "SELECT DISTINCT query, MAX(created_at) as created_at FROM search_history WHERE user_id = ? GROUP BY query ORDER BY created_at DESC, query ASC LIMIT ? OFFSET ?",
      (await me(r)).userId,
      ...page(q, 10, 100),
    ),
  "Failed to get history",
);

export const POST = act(
  "Add search history error:",
  (u, b: In<"query">) => {
    const query = str(b.query).trim();
    need(query, "query is required");
    need(query.length <= 500, "検索語は500文字以内で指定してください");
    limit(
      `search-history:${u}`,
      30,
      "検索履歴の保存が多すぎます。しばらく待ってから再試行してください。",
    );
    run("INSERT INTO search_history (user_id, query) VALUES (?, ?)", u, query);
    run(
      "DELETE FROM search_history WHERE user_id = ?1 AND id NOT IN (SELECT id FROM search_history WHERE user_id = ?1 ORDER BY id DESC LIMIT ?2)",
      u,
      searchHistoryLimit(u),
    );
    saveDbSoon();
    return { success: true };
  },
  "Failed to add history",
);

export const DELETE = act(
  "Delete search history error:",
  (u, { query }) => {
    need(query == null || typeof query === "string", "query must be a string");
    run(
      "DELETE FROM search_history WHERE user_id = ?" + (query ? " AND query = ?" : ""),
      u,
      ...(query ? [query] : []),
    );
    saveDbSoon();
    return { success: true };
  },
  "Failed to delete history",
);
