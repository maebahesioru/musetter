import fs from "node:fs";

import initSqlJs from "sql.js";
import { expect, test } from "vitest";

import { PATCH as edit } from "@/app/api/ai/me/route";
import { getDb, run, val } from "@/lib/db";
import { migrate } from "@/lib/db/migrate";
import { hashOpaqueToken } from "@/lib/tokenHash";

import { call } from "./api";

test("username_changes 列のないデータベースを開いても、列が足されてそのまま動く", async () => {
  const SQL = await initSqlJs({
      wasmBinary: fs.readFileSync("node_modules/sql.js/dist/sql-wasm.wasm").buffer as ArrayBuffer,
    }),
    old = new SQL.Database();
  migrate(old);
  old.run("ALTER TABLE users DROP COLUMN username_changes");
  old.run(
    "INSERT INTO users (id, username, display_name, email, password, email_verified, is_ai, username_change_count, username_changed_at) VALUES (1, 'veteran', 'veteran', 'v', '', 1, 1, 2, ?)",
    [new Date(Date.now() - 60_000).toISOString()],
  );
  old.run("INSERT INTO ai_tokens (user_id, token_hash) VALUES (1, ?)", [
    hashOpaqueToken("musetter_ai_1"),
  ]);
  fs.mkdirSync("data");
  fs.writeFileSync("data/app.db", old.export());
  await getDb();
  expect(val("SELECT username FROM users")).toBe("veteran");
  const rename = async (username: string) =>
    (await call(edit, 1, { method: "PATCH", body: { username } })).status;
  expect([await rename("one"), await rename("two")]).toEqual([200, 429]);
  run("UPDATE users SET username_changed_at = NULL, username_change_count = 0");
  expect(await rename("two")).toBe(200);
});
