import type { NextResponse } from "next/server";

import type { Answer } from "./route";

export const getCsrfToken = () => document.cookie.match(/(?:^|; )csrfToken=([^=;]*)/)?.[1];
export const bearer = (): Record<string, string> =>
  localStorage.accessToken ? { Authorization: "Bearer " + localStorage.accessToken } : {};
interface AuthHeaders {
  [name: string]: string;
  Authorization?: string;
}
export const authHeaders = (headers: AuthHeaders = {}, token?: string | null) => {
  try {
    token ||= localStorage.accessToken;
    const csrf = getCsrfToken();
    if (token) headers.Authorization = "Bearer " + token;
    if (csrf) headers["X-CSRF-Token"] = csrf;
  } catch {}
  return headers;
};
export const jsonHeaders = () => authHeaders({ "Content-Type": "application/json" });
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
export const json = async <T>(r: Response) => (await r.json()) as T;
export type Route = (...args: never[]) => Promise<Response>;
type Body<R> = R extends NextResponse<infer T> | Answer<infer T> ? T : never;
export type Payload<R extends Route> = Exclude<
  Body<Awaited<ReturnType<R>>>,
  { error: string } | undefined
>;
export const getJson = async <R extends Route = never>(url: string, init?: RequestInit) => {
  const r = await fetch(url, init);
  return r.ok ? json<Payload<R>>(r) : null;
};
export const send = (
  url: string,
  body: unknown,
  method = "POST",
  headers: Record<string, string> = { "Content-Type": "application/json" },
) => fetch(url, { method, headers, body: JSON.stringify(body) });
