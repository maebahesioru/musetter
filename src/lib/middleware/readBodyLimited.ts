import { NextRequest } from "next/server";

/**
 * Content-Length ヘッダは詐称・省略が可能なので信用せず、
 * 実際のストリームを上限バイト数まで読み切る。
 * 上限を超えた場合は読み取りを打ち切り null を返す（呼び出し側で 413/400）。
 */
async function readBytesLimited(
  request: NextRequest,
  maxBytes: number
): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return new Uint8Array(0);

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      try {
        await reader.cancel();
      } catch {
        // キャンセル失敗は無視（超過は既に確定している）
      }
      return null;
    }
    chunks.push(value);
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** 上限付き multipart/form-data 読み取り。超過・パース不能は null。 */
export async function readFormDataLimited(
  request: NextRequest,
  maxBytes: number
): Promise<FormData | null> {
  const bytes = await readBytesLimited(request, maxBytes);
  if (bytes === null) return null;
  const contentType = request.headers.get("content-type") ?? "";
  try {
    return await new Response(bytes as unknown as BodyInit, {
      headers: { "content-type": contentType },
    }).formData();
  } catch {
    return null;
  }
}
