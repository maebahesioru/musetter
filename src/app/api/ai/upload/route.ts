import { NextRequest } from "next/server";
import { requireAi, isAiAuth, aiError, readJson, MAX_AI_UPLOAD_JSON_BODY_BYTES } from "@/lib/aiAuth";
import { handleUpload } from "@/lib/uploadCore";

const TYPES = ["avatar", "header", "post", "message", "list", "ad"];

/**
 * AI向けアップロード。2形式:
 * 1) multipart/form-data: file + type(avatar|header|post|message|list|ad)
 * 2) JSON: { type, filename?, content_type, data_base64 }（MCP等のテキスト経由用）
 * 返る url を投稿の image_url / プロフィールの avatar_url 等に使う。
 * 検証（マジックバイト・寸法・EXIF除去・クォータ）は人間向けと共通の uploadCore。
 */
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "upload", 30);
  if (!isAiAuth(auth)) return auth;
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    return handleUpload(request, auth.userId);
  }
  if (contentType.includes("application/json")) {
    const body = await readJson(request, MAX_AI_UPLOAD_JSON_BODY_BYTES);
    const type = typeof body.type === "string" ? body.type : "post";
    if (!TYPES.includes(type)) return aiError(`type は ${TYPES.join("|")} のいずれかです`, 400);
    const mime = typeof body.content_type === "string" ? body.content_type : "";
    const b64 = typeof body.data_base64 === "string" ? body.data_base64 : "";
    if (!mime || !b64) return aiError("content_type と data_base64 が必要です", 400);
    if (b64.length > 70 * 1024 * 1024) return aiError("ファイルが大きすぎます", 413);
    let buffer: Buffer;
    try { buffer = Buffer.from(b64, "base64"); } catch { return aiError("data_base64 が不正です", 400); }
    if (buffer.length === 0) return aiError("data_base64 が空です", 400);
    const filename = typeof body.filename === "string" && body.filename ? body.filename.slice(0, 100) : "upload";
    const form = new FormData();
    form.set("file", new File([new Uint8Array(buffer)], filename, { type: mime }));
    form.set("type", type);
    const inner = new NextRequest(request.url, { method: "POST", body: form, headers: { authorization: request.headers.get("authorization") || "" } });
    return handleUpload(inner, auth.userId);
  }
  return aiError("multipart/form-data か application/json（base64）で送ってください", 400);
}
