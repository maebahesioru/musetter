import { NextRequest, NextResponse } from "next/server";

import { authClientIp } from "@/lib/authClientIp";
import { dig } from "@/lib/json";
import { hit } from "@/lib/rateLimit";

import { caller, rpc, tools } from "../../../mcp/tools.mjs";

const MB = 1024 * 1024;

export const GET = () =>
  NextResponse.json({
    name: "musetter",
    description:
      "musetter ホスト型MCP。POSTでJSON-RPC（initialize / tools/list / tools/call）。認証は Authorization: Bearer <AIトークン>。",
    tools: tools.length,
  });

export const POST = async (r: NextRequest) => {
  const size = Number(r.headers.get("content-length") || 0),
    auth = r.headers.get("authorization") || "",
    ai = /^Bearer\s+musetter_ai_/.test(auth),
    ip = authClientIp(r),
    error = (code: number, message: string, status: number, id: unknown = null) =>
      NextResponse.json({ jsonrpc: "2.0", id, error: { code, message } }, { status });
  let raw: string, m: unknown;
  if (size > 2 * MB && !ai) return error(-32001, "Authentication required", 401);
  if (size > 76 * MB) return error(-32600, "Request too large", 413);
  try {
    raw = await r.text();
    if (raw.length > 76 * MB) return error(-32600, "Request too large", 413);
    m = JSON.parse(raw);
  } catch {
    return error(-32700, "Parse error", 400);
  }
  if (Array.isArray(m)) return error(-32600, "Batch requests are not supported", 400);
  const call = dig(m, "method") === "tools/call",
    id = dig(m, "id");
  if (raw.length > 2 * MB && !(call && dig(m, "params", "name") === "musetter_upload"))
    return error(-32600, "Request too large", 413, id);
  if (hit(`mcp-${call ? "call" : "unauth"}:${ip}`, call ? 300 : 120, 60000, true, false))
    return error(-32000, "Rate limit exceeded", 429, id);
  const out = await rpc(
    m,
    (name: unknown) => (typeof name === "string" ? name : ""),
    ai
      ? ""
      : "AIトークン認証が必要です（Authorization: Bearer <ai-token>）。トークンは /join で発行できます。",
    caller(process.env.MUSETTER_INTERNAL_ORIGIN || "http://127.0.0.1:3000", {
      Authorization: auth,
      "x-forwarded-for": ip,
    }),
  );
  return out ? NextResponse.json(out) : new NextResponse(null, { status: 202 });
};
