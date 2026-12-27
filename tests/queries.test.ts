import fs from "node:fs";

import { expect, expectTypeOf, test } from "vitest";

import { db, getDb, one, run, val } from "@/lib/db";
import type { RowOf, Sql } from "@/lib/db/sql";

const src = new URL("../src/", import.meta.url),
  queries = fs
    .readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name))
    .flatMap((name) => [
      ...fs
        .readFileSync(new URL(name.replaceAll("\\", "/"), src), "utf8")
        .matchAll(/\b(?:rows|one|val|must|run)\(\s*(?:"((?:[^"\\\n]|\\.)*)"|`([^`$]*)`)\s*[,)]/g),
    ])
    .map(([, quoted, plain]) => plain ?? String(JSON.parse(`"${quoted}"`)));

test("ソースに書かれた SQL が、実際のスキーマで成り立つ", async () => {
  await getDb();
  for (const sql of queries) if (sql.trim().startsWith("CREATE TABLE")) run(sql);
  run("CREATE TABLE IF NOT EXISTS system_settings (key TEXT, value TEXT)");
  const broken = queries.flatMap((sql) => {
    try {
      db.prepare(sql).free();
      return [];
    } catch (e) {
      return `${String(e)}: ${sql}`;
    }
  });
  expect(queries.length).toBeGreaterThan(300);
  expect(broken).toEqual([]);
});

test("SQL の文字列から、行の型が決まる", async () => {
  await getDb();
  const user = one(
      "SELECT u.id, u.username name, u.avatar_url, (SELECT COUNT(*) FROM posts WHERE user_id = u.id) posts FROM users u WHERE u.id = ?",
      -1,
    ),
    count = val("SELECT COUNT(*) FROM users WHERE id = ?", -1);
  expect([user, count]).toEqual([undefined, 0]);
  expectTypeOf(user).toEqualTypeOf<
    { id: number; name: string; avatar_url: string | null; posts: number } | undefined
  >();
  expectTypeOf(count).toEqualTypeOf<number | undefined>();
  expectTypeOf<
    RowOf<"SELECT p.id, u.username, 'post' AS type, COALESCE(p.likes_count, 0) likes FROM posts p LEFT OUTER JOIN users u ON u.id = p.user_id WHERE p.id = ?">
  >().toEqualTypeOf<{ id: number; username: string | null; type: "post"; likes: number }>();
  expectTypeOf<
    RowOf<"SELECT MAX(COALESCE(p.views_count,0), COALESCE(p.likes_count,0) + COALESCE(p.comments_count,0)) as views FROM posts p">
  >().toEqualTypeOf<{ views: number }>();
  expectTypeOf<RowOf<"DELETE FROM drafts WHERE id = ? RETURNING image_url">>().toEqualTypeOf<{
    image_url: string | null;
  }>();
  expectTypeOf<Sql<"SELECT usernme FROM users">>().not.toExtend<string>();
});
