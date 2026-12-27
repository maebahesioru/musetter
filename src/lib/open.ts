import { timingSafeEqual } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";

import { verifyAccessToken } from "./auth";
import { parseStrictId } from "./queryParams";
import { hit } from "./rateLimit";
import {
  api,
  fail,
  input,
  need,
  saveDb,
  val,
  type In,
  type Log,
  type Params,
  Halt,
  type Reaction,
} from "./route";

export { limit } from "./rateLimit";
export * from "./route";

export const csrf = (r: NextRequest) => {
  const bytes = (s?: string | null) => Buffer.from(s ?? "", "utf16le"),
    a = bytes(r.headers.get("x-csrf-token")),
    b = bytes(r.cookies.get("csrfToken")?.value);
  need(
    a.length > 63 && a.length === b.length && timingSafeEqual(a, b),
    "CSRFトークンが無効です",
    403,
  );
};
export const me = async (r: NextRequest) =>
  (await verifyAccessToken(r)) ?? fail("認証が必要です", 401);
export const self = async (r: NextRequest, claimed: unknown) => {
  const { userId } = await me(r);
  need(String(claimed) === String(userId), "他のユーザーとして操作することはできません", 403);
  return userId;
};
type Act<T> = (u: number, b: In, c: { r: NextRequest; id: number; p: Params }) => T | Promise<T>;
type Parse = (p: Params) => number;
const write =
  (who: (r: NextRequest, b: In<"userId">) => Promise<number>) =>
  <T>(log: Log, f: Act<T>, message?: string, parse?: Parse) =>
    api(
      log,
      async (r, p) => {
        csrf(r);
        const id = parse?.(p) ?? 0,
          b = await input(r);
        return f(await who(r, b), b, { r, id, p });
      },
      message,
    );
export const act = write(async (r) => (await me(r)).userId);
export const claim = write((r, b) => self(r, b.userId));

export const cap = (key: string, max: number, error: string, after?: number) => {
  const l = hit(key, max);
  if (l)
    throw new Halt(
      () =>
        NextResponse.json(
          { error },
          {
            status: 429,
            headers: {
              "Retry-After": String(
                Math.max(1, l.wait ?? after ?? Math.ceil((l.reset - Date.now()) / 1000)),
              ),
            },
          },
        ),
      error,
    );
};
export const did = (
  u: number | null,
  action: Reaction,
  id: number,
  on: "post" | "comment" = "post",
) =>
  !!u &&
  !!val(
    `SELECT 1 FROM ${on === "post" ? "" : on + "_"}${action}s WHERE user_id = ? AND ${on}_id = ?`,
    u,
    id,
  );
export const listOf = (p: Params) => parseStrictId(p.id) ?? fail("Invalid ID");
export const ok = () => {
  saveDb();
  return { success: true };
};
export const busy = "操作が多すぎます。しばらく待ってから再試行してください。";
