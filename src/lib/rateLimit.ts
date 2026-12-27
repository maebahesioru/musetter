import { db, need, rows, run, saveDbSoon } from "./db";

interface Entry {
  count: number;
  reset: number;
  blocked?: number | null;
  violations: number;
}
const store = new Map<string, Entry>();
let warned = false,
  loaded = false;

const write = (sql: string, ...p: (string | number | null)[]) => {
  try {
    run(sql, ...p);
    saveDbSoon();
  } catch {}
};
const put = (key: string, e: Entry) =>
  write(
    "INSERT OR REPLACE INTO rate_limits (identifier, count, reset_time, blocked_until, violations) VALUES (?, ?, ?, ?, ?)",
    key,
    e.count,
    e.reset,
    e.blocked ?? null,
    e.violations,
  );
const live = (e: Entry) => Math.max(e.reset, e.blocked ?? 0) >= Date.now();
const load = () => {
  if (loaded || !db) return;
  loaded = true;
  run(
    "CREATE TABLE IF NOT EXISTS rate_limits (identifier TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_time INTEGER NOT NULL, blocked_until INTEGER, violations INTEGER NOT NULL DEFAULT 0)",
  );
  for (const { identifier, ...e } of rows<Entry & { identifier: string }>(
    "SELECT identifier, count, reset_time reset, blocked_until blocked, violations FROM rate_limits",
  ))
    if (live(e) && !store.has(identifier)) store.set(identifier, e);
};
setInterval(() => {
  load();
  for (const [k, e] of store) if (!live(e)) store.delete(k);
  write(
    "DELETE FROM rate_limits WHERE MAX(reset_time, COALESCE(blocked_until, 0)) < ?",
    Date.now(),
  );
  for (const [k, e] of store) put(k, e);
}, 60000).unref();

const off = () => process.env.RATE_LIMIT_ENABLED === "false";
export const hit = (
  key: string,
  max: number,
  windowMs = 60000,
  noBlock?: boolean,
  persist = true,
): { reset: number; wait?: number } | null => {
  const now = Date.now();
  load();
  if (off()) return null;
  if (!warned && process.env.NODE_ENV === "production" && !process.env.REDIS_URL) {
    console.warn(
      "⚠️ SECURITY WARNING: Using in-memory rate limiting in production. This is NOT secure. Please configure REDIS_URL for rate limiting. In-memory rate limiting can be bypassed by server restarts or in distributed environments.",
    );
    warned = true;
  }
  let e = store.get(key);
  if (e?.blocked && now < e.blocked)
    return { reset: e.blocked, wait: Math.ceil((e.blocked - now) / 1000) };
  if (!e || now > e.reset) store.set(key, (e = { count: 0, reset: now + windowMs, violations: 0 }));
  const over = ++e.count > max;
  if (persist) put(key, e);
  if (over && !noBlock && ++e.violations > 2) {
    e.blocked = now + Math.min(e.violations, 30) * 60000;
    if (persist) put(key, e);
  }
  return over ? e : null;
};
export const peek = (key: string, max: number) => {
  const e = store.get(key),
    left = (e?.reset ?? 0) - Date.now();
  return !off() && !!e && left >= 0 && e.count >= max && Math.max(1, Math.ceil(left / 1000));
};
export const forget = (key: string) => {
  store.delete(key);
  write("DELETE FROM rate_limits WHERE identifier = ?", key);
};
export const limit = (
  key: string,
  max: number,
  message: string,
  windowMs?: number,
  noBlock?: boolean,
) => need(!hit(key, max, windowMs, noBlock), message, 429);
