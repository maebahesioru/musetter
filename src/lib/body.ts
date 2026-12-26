export const readBytes = async (r: Request | Response, max: number) => {
  if (Number(r.headers.get("content-length")) > max) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (r.body)
    for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) {
      total += c.byteLength;
      if (total > max) return null;
      chunks.push(c);
    }
  return Buffer.concat(chunks);
};

// oxlint-disable-next-line typescript/no-explicit-any
export const readJsonSafe = async (r: Request, max = 1024 * 1024): Promise<Record<string, any>> => {
  try {
    const x = JSON.parse((await readBytes(r, max))!.toString("utf8"));
    return x && typeof x === "object" && !Array.isArray(x) ? x : {};
  } catch {
    return {};
  }
};
export const readFormDataLimited = async (r: Request, max: number) => {
  const bytes = await readBytes(r, max);
  try {
    return (
      bytes &&
      (await new Response(bytes as unknown as BodyInit, {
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
