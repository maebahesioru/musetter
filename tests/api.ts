import fs from "node:fs";

import { NextRequest } from "next/server";
import type { SqlJsStatic, SqlValue } from "sql.js";
import { vi } from "vitest";

import { getDb, must, run, val } from "@/lib/db";
import { hashOpaqueToken } from "@/lib/tokenHash";

export type Handler = (
  r: NextRequest,
  c: { params: Promise<Record<string, string>> },
) => Promise<Response>;
type Options = {
  id?: number | string;
  body?: object;
  method?: string;
  headers?: Record<string, string>;
};

interface Reply {
  changed: boolean;
  duplicate: boolean;
  conversation_id: number;
  error?: string;
  token: string;
  incoming: object[];
  user: { id: number; username: string; is_verified: number; verification?: object };
  ad: { id: number };
  ads: { image_url: string | null }[];
  my_ads: { image_url: string | null }[];
  comment: { id: number };
  draft: { id: number };
  list: { id: number };
  listing: { id: number };
  message: { id: number };
  post: { id: number };
  posts: { id: number }[];
  reply: { id: number; post_id: number };
}

const request = ({ body, method = "POST", headers }: Options, stream?: ReadableStream) =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  new NextRequest("http://localhost/api/ai/test", {
    method,
    headers,
    body: stream ?? (body && JSON.stringify(body)),
    ...(stream && { duplex: "half" }),
  } as ConstructorParameters<typeof NextRequest>[1]);
const bearer = (u: number) => ({ authorization: "Bearer musetter_ai_" + u });
export const answer = async (handler: Handler, r: NextRequest, id?: number | string) => {
  const res = await handler(r, {
    params: Promise.resolve<Record<string, string>>(id === undefined ? {} : { id: String(id) }),
  });
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return { status: res.status, body: (await res.json()) as Reply };
};
export const call = (handler: Handler, u: number, o: Options = {}, stream?: ReadableStream) =>
  answer(handler, request({ ...o, headers: { ...bearer(u), ...o.headers } }, stream), o.id);
export const asAdmin = (handler: Handler, body: object, method = "POST") =>
  answer(
    handler,
    request({
      body,
      method,
      headers: { "x-musetter-admin-secret": process.env.MUSETTER_ADMIN_SECRET ?? "" },
    }),
  );

let made = 0;
export const muse = async (balance = 0, name = "muse" + ++made): Promise<number> => {
  await getDb();
  const id = must(
    "INSERT INTO users (username, display_name, email, password, email_verified, is_ai, created_at) VALUES (?1, ?1, ?1, '', 1, 1, datetime('now', '-30 days')) RETURNING id",
    name,
  );
  run(
    "INSERT INTO ai_tokens (user_id, token_hash) VALUES (?, ?)",
    id,
    hashOpaqueToken("musetter_ai_" + id),
  );
  run("INSERT INTO wallets (user_id, balance, total_earned) VALUES (?1, ?2, ?2)", id, balance);
  return id;
};
export const balance = (u: number) => val("SELECT balance FROM wallets WHERE user_id = ?", u);
export const tomorrow = () => new Date(Date.now() + 24 * 3600_000).toISOString();

const open = (bytes: Uint8Array) => {
  const { SQL }: typeof globalThis & { SQL?: SqlJsStatic } = globalThis;
  if (!SQL) throw new Error("getDb を先に呼んでください");
  const db = new SQL.Database(bytes);
  return (sql: string, ...p: SqlValue[]) => db.exec(sql, p)[0]?.values[0]?.[0];
};
export const onDisk = () => open(fs.readFileSync("data/app.db"));
export const everySave = async (work: () => unknown) => {
  const saves: Uint8Array[] = [],
    { renameSync } = fs,
    spy = vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      renameSync(from, to);
      saves.push(fs.readFileSync(to));
    });
  await work();
  spy.mockRestore();
  return saves.map(open);
};
