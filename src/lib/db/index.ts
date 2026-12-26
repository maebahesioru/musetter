import fs from "node:fs";
import path from "node:path";

import initSqlJs, { type Database, type SqlJsStatic, type SqlValue } from "sql.js";

import type { readJsonSafe } from "../body";
import { migrate } from "./migrate";

const data = (...p: string[]) => path.join(process.cwd(), "data", ...p),
  FILE = data("app.db"),
  BACKUPS = data("backups"),
  g = globalThis as unknown as { db: Database; SQL?: SqlJsStatic };
export let db = g.db;

export type Row = Awaited<ReturnType<typeof readJsonSafe>>;
export const rows = <T = Row>(sql: string, ...p: SqlValue[]): T[] => {
  const r = db.exec(sql, p)[0];
  return r ? r.values.map((v) => Object.fromEntries(r.columns.map((c, i) => [c, v[i]])) as T) : [];
};
export const one = <T = Row>(sql: string, ...p: SqlValue[]): T | undefined => rows<T>(sql, ...p)[0];
export const val = (sql: string, ...p: SqlValue[]): Row[string] =>
  db.exec(sql, p)[0]?.values[0]?.[0];
export const marks = (a: unknown[]) => a.map(() => "?").join(",");
export const run = (sql: string, ...p: SqlValue[]) => {
  db.run(sql, p);
};
let inTx = false;
export const tx = <T>(f: () => T): T => {
  if (inTx) return f();
  run("BEGIN IMMEDIATE");
  inTx = true;
  try {
    const r = f();
    run("COMMIT");
    return r;
  } catch (e) {
    run("ROLLBACK");
    throw e;
  } finally {
    inTx = false;
  }
};
type Err = (message: string, status?: number, code?: string) => Response;
export const fail = (m: string, s = 400, c?: string): never => {
  throw (f: Err) => f(m, s, c);
};
export function need(x: unknown, m: string, s?: number, c?: string): asserts x {
  if (!x) fail(m, s, c);
}
export const attempt = (label: string, f: () => unknown) => {
  try {
    f();
    return true;
  } catch (e) {
    console.error(label, e);
    return false;
  }
};
export const toggle = (
  table: string,
  column: string,
  u: number,
  id: number | string,
  add: boolean,
  count?: string,
  owner = "user_id",
) => {
  const where = `FROM ${table} WHERE ${owner} = ? AND ${column} = ?`,
    c = table.replace("comment_", "") + "_count";
  if (!!val("SELECT 1 " + where, u, id) === add) return false;
  run(add ? `INSERT INTO ${table} (${owner}, ${column}) VALUES (?, ?)` : "DELETE " + where, u, id);
  if (count)
    run(
      `UPDATE ${count} SET ${c} = ${add ? c + " + 1" : `CASE WHEN ${c} > 0 THEN ${c} - 1 ELSE 0 END`} WHERE id = ?`,
      id,
    );
  saveDb();
  return true;
};

const write = (d: Database) => {
  const tmp = `${FILE}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(tmp, d.export(), { flush: true });
    fs.renameSync(tmp, FILE);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
};
export const getDb = async () => {
  if (db) return db;
  const SQL = (g.SQL ??= await initSqlJs({
    wasmBinary: fs.readFileSync(
      path.join(process.cwd(), "node_modules", "sql.js", "dist", "sql-wasm.wasm"),
    ).buffer as ArrayBuffer,
  }));
  fs.mkdirSync(data(), { recursive: true });
  const old = fs.existsSync(FILE);
  let next = new SQL.Database(old ? fs.readFileSync(FILE) : undefined);
  if (old) {
    const marker = data("backups", ".pending-restore"),
      name = fs.existsSync(marker) ? fs.readFileSync(marker, "utf8").trim() : "",
      file = data("backups", name);
    if (/^[\w.-]*\.db$/.test(name)) {
      if (fs.existsSync(file)) {
        next = new SQL.Database(fs.readFileSync(file));
        console.log("[Backup] Applied scheduled restore: " + name);
      } else console.error("[Backup] Scheduled restore file missing: " + name);
      fs.rmSync(marker);
    }
  }
  const migrated = migrate(next);
  db = g.db = next;
  if (!old || migrated) write(db);
  return db;
};

const backup = () => {
  const name = `app_${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.db`;
  fs.mkdirSync(BACKUPS, { recursive: true });
  fs.copyFileSync(FILE, data("backups", name));
  console.log("[Backup] Created: " + name);
  for (const { old } of fs
    .readdirSync(BACKUPS)
    .filter((f) => /^app_.*\.db$/.test(f))
    .map((f) => ({ old: f, at: +fs.statSync(data("backups", f)).mtime }))
    .sort((a, b) => b.at - a.at)
    .slice(10)) {
    fs.unlinkSync(data("backups", old));
    console.log("[Backup] Deleted old backup: " + old);
  }
};
let backedUp = 0,
  saved = 0,
  timer: unknown;
export const saveDb = () => {
  if (!db || inTx) return;
  write(db);
  saved = Date.now();
  if (saved - backedUp > 1800000) {
    attempt("[Backup] Error:", backup);
    backedUp = saved;
  }
};
export const saveDbSoon = () => {
  if (db)
    timer ??= setTimeout(
      () => {
        timer = undefined;
        attempt("Deferred saveDb failed:", saveDb);
      },
      Math.max(0, saved + 5000 - Date.now()),
    );
};
