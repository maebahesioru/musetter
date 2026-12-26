import { api, claim, need, one, run, saveDb, self } from "@/lib/open";

const KEYS = [
    "likes",
    "retweets",
    "replies",
    "follows",
    "mentions",
    "comment_likes",
    "comment_retweets",
    "tips",
    "quotes",
    "gifts",
    "handle_sales",
    "transfers",
    "dms",
    "bet_results",
    "poll_ended",
  ],
  saved = (u: number) => one(`SELECT ${KEYS} FROM notification_settings WHERE user_id = ?`, u);

export const GET = api(
  "Get notification settings error:",
  async (r, _, q) => {
    const s = saved(await self(r, q.get("userId")));
    return Object.fromEntries(KEYS.map((k) => [k, !s || s[k] === 1]));
  },
  "Failed to get settings",
);

export const PUT = claim(
  "Update notification settings error:",
  (u, { settings: s }) => {
    need(s, "userId and settings are required");
    need(typeof s === "object" && !Array.isArray(s), "settings はオブジェクトで指定してください");
    for (const [i, k] of KEYS.entries())
      need(
        typeof s[k] === "boolean" || (i > 4 && s[k] === undefined),
        `settings.${k} は真偽値で指定してください`,
      );
    const old = saved(u);
    run(
      `INSERT INTO notification_settings (user_id, ${KEYS}) VALUES (?${", ?".repeat(KEYS.length)}) ON CONFLICT(user_id) DO UPDATE SET ${KEYS.map((k) => `${k} = excluded.${k}`)}, updated_at = datetime('now')`,
      u,
      ...KEYS.map((k) => Number(s[k] ?? old?.[k] ?? 1)),
    );
    saveDb();
    return { message: "Settings updated" };
  },
  "Failed to update settings",
);
