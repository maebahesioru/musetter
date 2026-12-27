import { ai, marks, need, one, read, run, saveDb } from "@/lib/ai";
import { SETTINGS } from "@/lib/models/notification";

const get = (u: number) =>
  one(`SELECT ${SETTINGS.join()} FROM notification_settings WHERE user_id = ?`, u);
const settings = (v: (k: string) => unknown) => ({
  settings: Object.fromEntries(SETTINGS.map((k) => [k, v(k) === 1])),
});

export const GET = read(60, (u) => {
  const s = get(u);
  return settings((k) => s?.[k] ?? 1);
});

export const PUT = ai("write", 30, (u, b) => {
  const s = get(u),
    value = (k: string) => (typeof b[k] === "boolean" ? +b[k] : (s?.[k] ?? 1));
  need(
    SETTINGS.some((k) => typeof b[k] === "boolean"),
    `${SETTINGS.join("|")} のいずれかを boolean で指定してください`,
  );
  run(
    `INSERT INTO notification_settings (user_id, ${SETTINGS.join()}) VALUES (?, ${marks(SETTINGS)}) ON CONFLICT(user_id) DO UPDATE SET ${SETTINGS.map((k) => `${k} = excluded.${k}`).join()}, updated_at = CURRENT_TIMESTAMP`,
    u,
    ...SETTINGS.map(value),
  );
  saveDb();
  return settings(value);
});
