import { createHmac, timingSafeEqual } from "node:crypto";

import type { NextRequest } from "next/server";

import { verifyAccessToken } from "./auth";
import { need } from "./db";
import { dig } from "./json";

const IDS = (process.env.ADMIN_USER_IDS ?? "").split(",").map((s) => parseInt(s.trim(), 10));
const same = (a: string, b: string) => {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const valid = (token: string) => {
  const {
      ADMIN_DASHBOARD_ID: id,
      ADMIN_DASHBOARD_PASSWORD: password,
      ADMIN_SESSION_SECRET,
      JWT_SECRET,
    } = process.env,
    secret = ADMIN_SESSION_SECRET || JWT_SECRET,
    dot = token.lastIndexOf(".");
  if (id && password && same(Buffer.from(token, "base64").toString(), `${id}:${password}`))
    return true;
  if (!token.startsWith("adm1.") || !id || !secret || secret.length < 16 || dot < 6) return false;
  const payload = token.slice(5, dot);
  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, "base64url").toString()),
      exp = dig(claims, "exp"),
      sub = dig(claims, "sub");
    return (
      typeof exp === "number" &&
      typeof sub === "string" &&
      same(
        token.slice(dot + 1),
        createHmac("sha256", secret).update(payload).digest("base64url"),
      ) &&
      exp > Date.now() &&
      same(sub, id)
    );
  } catch {
    return false;
  }
};
export const requireAdmin = async (r: NextRequest) =>
  need(
    valid(r.headers.get("x-admin-token") ?? "") ||
      IDS.includes((await verifyAccessToken(r))?.userId ?? -1),
    "管理者認証が必要です",
    401,
  );
