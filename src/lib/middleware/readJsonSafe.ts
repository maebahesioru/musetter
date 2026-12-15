import { NextRequest } from "next/server";

/**
 * ボディが空でも例外を投げない JSON リーダー。
 * DELETE など「ボディ省略可」のリクエストで request.json() が
 * "Unexpected end of JSON input" を投げて 500 になるのを防ぐ。
 */
// ボディサイズ上限（DoS 対策）。Route Handler には Server Actions の 1MB 制限が効かないため自前で切る。
export const MAX_JSON_BODY_BYTES = 1 * 1024 * 1024;

// 値は呼び出し側で個別に検証しているため、型は緩めに保つ（strict 下での any 伝播を許容）
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readJsonSafe(
  request: NextRequest,
  maxBytes: number = MAX_JSON_BODY_BYTES
): Promise<Record<string, any>> {
  try {
    const declared = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {};
    }

    let text: string;
    if (!request.body) {
      text = await request.text();
    } else {
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      let tooLarge = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          tooLarge = true;
          break;
        }
        chunks.push(value);
      }
      if (tooLarge) {
        try {
          await reader.cancel();
        } catch {
          // キャンセル失敗は無視（呼び出し側は 400 経路に落ちる）
        }
        return {};
      }
      text = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
    }
    if (!text || !text.trim()) return {};
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
