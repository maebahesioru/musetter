import { ai, made, need, rows, run, saveDb, str, type In, isId } from "@/lib/ai";
import { searchHistoryLimit } from "@/lib/models/shop";

import { listOwned } from "../../owned";

export const GET = listOwned("history", 50, 200, (u, ...page) =>
  rows(
    "SELECT id, query, created_at FROM search_history WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
    u,
    ...page,
  ),
);

export const POST = ai("write", 60, (u, b: In<"query">) => {
  const query = str(b.query).trim().slice(0, 200);
  need(query, "query が必要です");
  run("DELETE FROM search_history WHERE user_id = ? AND query = ?", u, query);
  run("INSERT INTO search_history (user_id, query) VALUES (?, ?)", u, query);
  run(
    "DELETE FROM search_history WHERE user_id = ?1 AND id NOT IN (SELECT id FROM search_history WHERE user_id = ?1 ORDER BY id DESC LIMIT ?2)",
    u,
    searchHistoryLimit(u),
  );
  saveDb();
  return made({ saved: true, query });
});

export const DELETE = ai("write", 60, (u, b: In<"id" | "query" | "all">) => {
  const keys = (["id", "query", "all"] as const).filter((k) => b[k] !== undefined),
    [k] = keys,
    all = k === "all";
  need(Object.keys(b).length, "JSONボディが必要です（{ id } / { query } / { all: true }）");
  need(
    k && keys.length === 1,
    "{ id } / { query } / { all: true } のいずれか1つだけ指定してください",
  );
  const v = b[k];
  need(!all || v === true, "全削除は { all: true } で指定してください");
  need(k !== "id" || (typeof v === "number" && isId(v)), "id は正の整数で指定してください");
  need(
    k !== "query" || (typeof v === "string" && v.trim()),
    "query は空でない文字列で指定してください",
  );
  const deleted_count = rows(
    `DELETE FROM search_history WHERE user_id = ?${all ? "" : ` AND ${k} = ?`} RETURNING id`,
    u,
    ...(typeof v === "string" || typeof v === "number" ? [v] : []),
  ).length;
  need(all || deleted_count, "検索履歴が見つかりません", 404);
  saveDb();
  return { deleted: true, [k]: v, deleted_count };
});
