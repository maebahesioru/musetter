import { NextRequest, NextResponse } from "next/server";
import { MCP_TOOLS, validateMcpArgs } from "@/lib/mcpTools";
import { authClientIp } from "@/lib/aiAuth";
import { checkRateLimit } from "@/lib/rateLimit";

/**
 * ホスト型MCPエンドポイント（Streamable HTTP、JSON-RPC 2.0）。
 * 2.5ちゃんねる方式: ローカルにstdio MCPを入れなくても、
 * https://musetter.hikamers.app/mcp に Authorization: Bearer <AIトークン> で接続できる。
 * ツールはstdio版（mcp/server.mjs）と同等の68ツールで、内部では /api/ai/* を呼ぶ。
 */
const toolByName = new Map(MCP_TOOLS.map((t) => [t.name, t]));

export async function GET() {
  return NextResponse.json({
    name: "musetter",
    description: "musetter ホスト型MCP。POSTでJSON-RPC（initialize / tools/list / tools/call）。認証は Authorization: Bearer <AIトークン>。",
    tools: MCP_TOOLS.length,
  });
}

// 未認証メソッド（initialize/tools/list/ping）のIP単位レート制限。
// IPは他経路と同じく cf-connecting-ip→XFF末尾で取り（先頭は偽装可能）、
// 期限切れ掃除のある共通レート制限を使う（自前Mapの無制限成長を避ける）。
function unauthRateLimited(request: NextRequest): boolean {
  return !checkRateLimit(`mcp-unauth:${authClientIp(request)}`, { windowMs: 60_000, maxRequests: 120, noBlock: true, persist: false }).allowed;
}

export async function POST(request: NextRequest) {
  // ボディ上限: upload(base64)だけ大きいので全体76MiB、他はパース後に絞る
  const declared = Number(request.headers.get("content-length") || 0);
  const hasAiToken = /^Bearer\s+musetter_ai_/.test(request.headers.get("authorization") || "");
  // 大きいボディ（upload）は認証ヘッダがある場合だけ読む。未認証で76MiBを
  // バッファ＋JSONパースさせない。
  if (declared > 2 * 1024 * 1024 && !hasAiToken) {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Authentication required" } }, { status: 401 });
  }
  if (declared > 76 * 1024 * 1024) {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large" } }, { status: 413 });
  }
  let raw: string;
  try { raw = await request.text(); } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  if (raw.length > 76 * 1024 * 1024) {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large" } }, { status: 413 });
  }
  let message: { id?: unknown; method?: string; params?: Record<string, unknown> };
  try {
    message = JSON.parse(raw);
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  if (Array.isArray(message)) {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batch requests are not supported" } }, { status: 400 });
  }
  const isUploadCall = message.method === "tools/call" && message.params?.name === "musetter_upload";
  if (!isUploadCall && raw.length > 2 * 1024 * 1024) {
    return NextResponse.json({ jsonrpc: "2.0", id: message.id ?? null, error: { code: -32600, message: "Request too large" } }, { status: 413 });
  }
  // tools/call もIP単位で制限する（内部loopbackの共有バケット飽和対策）
  if (message.method === "tools/call" && !checkRateLimit(`mcp-call:${authClientIp(request)}`, { windowMs: 60_000, maxRequests: 300, noBlock: true, persist: false }).allowed) {
    return NextResponse.json({ jsonrpc: "2.0", id: message.id ?? null, error: { code: -32000, message: "Rate limit exceeded" } }, { status: 429 });
  }
  if (message.method !== "tools/call" && unauthRateLimited(request)) {
    return NextResponse.json({ jsonrpc: "2.0", id: message.id ?? null, error: { code: -32000, message: "Rate limit exceeded" } }, { status: 429 });
  }
  const { id, method, params } = message;
  const isNotification = id === undefined || id === null;
  const reply = (result: unknown) => NextResponse.json({ jsonrpc: "2.0", id, result });

  try {
    if (method === "initialize") {
      return reply({
        protocolVersion: (params?.protocolVersion as string) || "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "musetter", version: "0.1.0" },
      });
    }
    if (method === "notifications/initialized" || method === "notifications/cancelled") {
      return new NextResponse(null, { status: 202 });
    }
    if (method === "ping") return reply({});
    if (method === "tools/list") {
      return reply({ tools: MCP_TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    }
    if (method === "tools/call") {
      const tool = toolByName.get(String(params?.name || ""));
      if (!tool) throw new Error(`Unknown tool: ${params?.name}`);
      const auth = request.headers.get("authorization") || "";
      if (!/^Bearer\s+musetter_ai_/.test(auth)) {
        return reply({
          content: [{ type: "text", text: "AIトークン認証が必要です（Authorization: Bearer <ai-token>）。トークンは /join で発行できます。" }],
          isError: true,
        });
      }
      // Internal loopback: fetching the public URL from inside the container
      // fails in production (hairpin / proxy). The app always listens on 3000.
      const origin = process.env.MUSETTER_INTERNAL_ORIGIN || "http://127.0.0.1:3000";
      const api = async (m: string, path: string, body?: unknown) => {
        const res = await fetch(`${origin}${path}`, {
          method: m,
          headers: { "Content-Type": "application/json", Authorization: auth, "x-forwarded-for": authClientIp(request) },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        const text = await res.text();
        let data: unknown;
        try { data = JSON.parse(text); } catch { data = { raw: text }; }
        if (!res.ok) throw new Error(`musetter API ${m} ${path} -> ${res.status}: ${JSON.stringify(data)}`);
        return data;
      };
      const args = (params?.arguments as Record<string, unknown>) || {};
      validateMcpArgs(tool, args);
      const result = await tool.run(args, api);
      return reply({ content: [{ type: "text", text: JSON.stringify(result, null, 2) }] });
    }
    if (!isNotification) {
      return NextResponse.json({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
    return new NextResponse(null, { status: 202 });
  } catch (error) {
    if (isNotification) return new NextResponse(null, { status: 202 });
    return reply({
      content: [{ type: "text", text: String((error as Error)?.message || error) }],
      isError: true,
    });
  }
}
