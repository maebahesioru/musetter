import { NextRequest, NextResponse } from "next/server";

import { apiError } from "./apiResponse";
import { readJsonSafe, type Body } from "./body";
import { getDb, Halt } from "./db";
import { parseBoundedInt } from "./queryParams";

export * from "./db";
export { apiError, type Body };

export type In<K extends string = string> = URLSearchParams & Body<K>;
type Err = (message: string, status?: number, code?: string) => Response;
export type Params = { id?: string; tag?: string; provider?: string; path?: string[] };
export type Ctx = { params: Promise<Params> };

export const str = (x: unknown, d = "") => (typeof x === "string" ? x : d);
export const has = (x: unknown) => x != null && x !== "";
export const num = (x: unknown) => (typeof x === "number" ? x : null);
export const isId = (x: unknown): x is number =>
  typeof x === "number" && Number.isInteger(x) && x > 0;
export const oneOf = <T extends string>(x: unknown, ...list: readonly T[]): x is T =>
  list.some((v) => v === x);
export const made = <T>(x: T) => NextResponse.json(x, { status: 201 });
// oxlint-disable typescript/no-unsafe-type-assertion
export const query = (r: NextRequest) => new URL(r.url).searchParams as In;
export const page = (q: URLSearchParams, d: number, max: number, ...p: string[]) => {
  const g = (k: string) => (p.length ? p : [""]).map((x) => q.get(x + k)).find((v) => v !== null);
  return [parseBoundedInt(g("limit"), d, 1, max), parseBoundedInt(g("offset"), 0, 0, 1e6)] as const;
};
export const input = async (r: NextRequest) =>
  (r.method === "GET" || r.method === "HEAD" ? query(r) : await readJsonSafe(r)) as In;
// oxlint-enable typescript/no-unsafe-type-assertion
type Data<T> = T extends NextResponse<infer B> ? B : T extends Response ? never : T;
export type Answer<T> = Response & { readonly data?: T };
const send = <T>(x: T): Answer<Data<T>> => (x instanceof Response ? x : NextResponse.json(x));
export const guard = async <T>(
  f: () => T | Promise<T>,
  err: Err,
  other: (e: unknown) => Response = (e) => {
    throw e;
  },
): Promise<Answer<Data<T>>> => {
  try {
    return send(await f());
  } catch (e) {
    return e instanceof Halt ? e.reply(err) : other(e);
  }
};
export type Log = string | ((e: unknown) => void);
export const quiet = (label: string) => (e: unknown) =>
  process.env.NODE_ENV === "production"
    ? console.error(label + " occurred")
    : console.error(label + ":", e);
export const api =
  <T>(
    log: Log,
    f: (r: NextRequest, p: Params, q: In) => T | Promise<T>,
    message = "Internal server error",
  ) =>
  (r: NextRequest, c: Ctx) =>
    guard(
      async () => {
        await getDb();
        return f(r, await c?.params, query(r));
      },
      apiError,
      (e) => {
        if (typeof log === "string") console.error(log, e);
        else log(e);
        return apiError(message, 500);
      },
    );
