import { ai, identify, need, str, oneOf } from "@/lib/ai";
import { readJsonSafe, type Body } from "@/lib/body";
import { handleUpload, UPLOAD_TYPES } from "@/lib/uploadCore";

export const POST = ai("upload", 30, async (u, _, __, { r }) => {
  const sent = r.headers.get("content-type") || "",
    recheck = () => identify(r);
  if (sent.includes("multipart/form-data")) return handleUpload(r, u, recheck);
  need(
    sent.includes("application/json"),
    "multipart/form-data か application/json（base64）で送ってください",
  );
  const b: Body<"type" | "content_type" | "data_base64" | "filename"> = await readJsonSafe(
      r,
      72 * 1024 * 1024,
    ),
    kind = str(b.type, "post"),
    type = str(b.content_type),
    data = str(b.data_base64);
  need(oneOf(kind, ...UPLOAD_TYPES), `type は ${UPLOAD_TYPES.join("|")} のいずれかです`);
  need(type && data, "content_type と data_base64 が必要です");
  need(data.length <= 70 * 1024 * 1024, "ファイルが大きすぎます", 413);
  const buffer = Buffer.from(data, "base64"),
    form = new FormData();
  need(buffer.length, "data_base64 が空です");
  form.set(
    "file",
    new File([new Uint8Array(buffer)], str(b.filename).slice(0, 100) || "upload", { type }),
  );
  form.set("type", kind);
  return handleUpload(new Request(r.url, { method: "POST", body: form }), u, recheck);
});
