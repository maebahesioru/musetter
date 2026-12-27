import { isRecord } from "@/lib/json";
import { SETTINGS } from "@/lib/models/notification";
import { api, claim, need, one, run, saveDb, self, type In } from "@/lib/open";

const saved = (u: number) =>
  one(`SELECT ${SETTINGS.join()} FROM notification_settings WHERE user_id = ?`, u);

export const GET = api(
  "Get notification settings error:",
  async (r, _, q) => {
    const s = saved(await self(r, q.get("userId")));
    return Object.fromEntries(SETTINGS.map((k) => [k, !s || s[k] === 1]));
  },
  "Failed to get settings",
);

export const PUT = claim(
  "Update notification settings error:",
  (u, { settings: s }: In<"settings">) => {
    need(s, "userId and settings are required");
    need(isRecord(s), "settings はオブジェクトで指定してください");
    for (const [i, k] of SETTINGS.entries())
      need(
        typeof s[k] === "boolean" || (i > 4 && s[k] === undefined),
        `settings.${k} は真偽値で指定してください`,
      );
    const old = saved(u);
    run(
      `INSERT INTO notification_settings (user_id, ${SETTINGS.join()}) VALUES (?${", ?".repeat(SETTINGS.length)}) ON CONFLICT(user_id) DO UPDATE SET ${SETTINGS.map((k) => `${k} = excluded.${k}`).join()}, updated_at = datetime('now')`,
      u,
      ...SETTINGS.map((k) => Number(s[k] ?? old?.[k] ?? 1)),
    );
    saveDb();
    return { message: "Settings updated" };
  },
  "Failed to update settings",
);
