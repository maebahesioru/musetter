import fs from "node:fs";

import { expect, test } from "vitest";

import { getDb, rows } from "@/lib/db";

const source = fs.readFileSync(new URL("../src/lib/db/tables.ts", import.meta.url), "utf8");

test("表の型が、実際のスキーマと一致する", async () => {
  await getDb();
  const declared = [...source.matchAll(/^ {2}(\w+): \{\n([^}]*)\}/gm)].flatMap(
      ([, table = "", body = ""]) =>
        [...body.matchAll(/(\w+: [^;]+);/g)].map(
          ([, column = ""]) => `${table}.${column.replace(/\b[A-Z]\w+/, "string")}`,
        ),
    ),
    actual = rows<{ name: string }>(
      "SELECT m.name || '.' || c.name || ': ' || CASE WHEN c.type IN ('INTEGER', 'REAL') THEN 'number' ELSE 'string' END || CASE WHEN c.\"notnull\" OR c.pk OR c.dflt_value IS NOT NULL THEN '' ELSE ' | null' END AS name FROM sqlite_master m JOIN pragma_table_info(m.name) c WHERE m.type = 'table' AND m.name NOT LIKE 'sqlite_%'",
    ).map((r) => r.name);
  expect(declared.toSorted()).toEqual(actual.toSorted());
});
