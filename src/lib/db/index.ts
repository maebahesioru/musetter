import fs from "node:fs";
import path from "node:path";

import initSqlJs, { type Database, type SqlJsStatic, type SqlValue } from "sql.js";

import { migrate } from "./migrate";
import type { Claimed, Row, RowOf, Sql, ValueOf } from "./sql";
import type { ColumnOf, Table } from "./tables";

const data = (...p: string[]) => path.join(process.cwd(), "data", ...p),
  FILE = data("app.db"),
  BACKUPS = data("backups"),
  g: typeof globalThis & { db?: Database; SQL?: SqlJsStatic } = globalThis;
// oxlint-disable-next-line typescript/no-non-null-assertion
export let db = g.db!;

export type { Cols, ColumnOf, Reaction, Table, Tables } from "./tables";
export type { Row, SqlValue };
export function rows<T extends object = never>(sql: Claimed<T>, ...p: SqlValue[]): NoInfer<T>[];
export function rows<const S extends string>(sql: S & Sql<S>, ...p: SqlValue[]): RowOf<S>[];
export function rows(sql: string, ...p: SqlValue[]): Row[] {
  const r = db.exec(sql, p)[0];
  return r
    ? r.values.map((v) => Object.fromEntries(r.columns.map((c, i) => [c, v[i] ?? null])))
    : [];
}
export function one<T extends object = never>(
  sql: Claimed<T>,
  ...p: SqlValue[]
): NoInfer<T> | undefined;
export function one<const S extends string>(
  sql: S & Sql<S>,
  ...p: SqlValue[]
): RowOf<S> | undefined;
export function one(sql: string, ...p: SqlValue[]): Row | undefined {
  return rows(sql, ...p)[0];
}
export function val<T extends SqlValue = never>(
  sql: Claimed<T>,
  ...p: SqlValue[]
): NoInfer<T> | undefined;
export function val<const S extends string>(
  sql: S & Sql<S>,
  ...p: SqlValue[]
): ValueOf<S> | undefined;
export function val(sql: string, ...p: SqlValue[]): SqlValue | undefined {
  return db.exec(sql, p)[0]?.values[0]?.[0];
}
export const sure = <T>(x: T | undefined): T => {
  if (x === undefined) throw new Error("Expected a row");
  return x;
};
export function must<T extends SqlValue = never>(sql: Claimed<T>, ...p: SqlValue[]): NoInfer<T>;
export function must<const S extends string>(sql: S & Sql<S>, ...p: SqlValue[]): ValueOf<S>;
export function must(sql: string, ...p: SqlValue[]): SqlValue {
  return sure(val(sql, ...p));
}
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
export class Halt extends Error {
  readonly reply: (f: Err) => Response;
  constructor(reply: (f: Err) => Response, message = "") {
    super(message);
    this.reply = reply;
  }
}
export const fail = (m: string, s = 400, c?: string): never => {
  throw new Halt((f) => f(m, s, c), m);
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
export const toggle = <T extends Table>(
  table: T,
  column: ColumnOf<T>,
  u: number,
  id: number | string,
  add: boolean,
  count?: "posts" | "comments",
  owner: ColumnOf<T> | "user_id" = "user_id",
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
    ).buffer,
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
