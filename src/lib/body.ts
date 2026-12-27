import { isRecord } from "./json";

export const readBytes = async (r: Request | Response, max: number) => {
  if (Number(r.headers.get("content-length")) > max) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (r.body)
    for await (const c of r.body) {
      total += c.byteLength;
      if (total > max) return null;
      chunks.push(c);
    }
  return Buffer.concat(chunks);
};

export type Body<K extends string = string> = { [P in K]?: unknown };
export const readJsonSafe = async (r: Request, max = 1024 * 1024): Promise<Body> => {
  try {
    const bytes = await readBytes(r, max),
      x: unknown = bytes && JSON.parse(bytes.toString("utf8"));
    return isRecord(x) ? x : {};
  } catch {
    return {};
  }
};
export const readFormDataLimited = async (r: Request, max: number) => {
  const bytes = await readBytes(r, max);
  try {
    return (
      bytes &&
      (await new Response(bytes, {
        headers: { "content-type": r.headers.get("content-type") ?? "" },
      }).formData())
    );
  } catch {
    return null;
  }
};
export const readTextLimited = async (r: Response, max: number) => {
  const bytes = await readBytes(r, max);
  return bytes && new TextDecoder().decode(bytes);
};
