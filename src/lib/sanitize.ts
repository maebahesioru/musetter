const HIDDEN = "\\u007F\\u200B\\u200E\\u200F\\u202A-\\u202E\\u2060\\u2066-\\u2069\\uFEFF";
const CONTROL = new RegExp(`[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F${HIDDEN}]`, "g"),
  FORBIDDEN = new RegExp(`[\\u0000-\\u001F${HIDDEN}]`);

const removeUpToLast = (end: string, s: string, unsafe: RegExp) => {
  const n = s.lastIndexOf(end) + 1;
  return s.slice(0, n).replace(unsafe, "") + s.slice(n);
};
const strip = (s: string) =>
  removeUpToLast(
    ";",
    removeUpToLast(">", s, /<[^>]*>/g)
      .replace(/on\w{1,64}\s*=\s*["'][^"']*["']/gi, "")
      .replace(/javascript:/gi, ""),
    /data:(?!image\/)[^;]+;/gi,
  );
export const sanitizeContent = (s: unknown) => {
  let text = typeof s === "string" ? s.replace(CONTROL, "") : "";
  for (let pass = 0; pass < 10; pass++) {
    const next = strip(text);
    if (next === text) return text.trim();
    text = next;
  }
  return "";
};
export const hasControl = (s: string) => /(?![\x80-\x9f])\p{Cc}/u.test(s);
export const isValidUsername = (s: string) => /^[a-zA-Z0-9_]{1,20}$/.test(s);
export const isValidEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 254;
export const isValidDisplayName = (s: unknown) =>
  typeof s === "string" && !!s.trim() && s.length <= 50 && !FORBIDDEN.test(s);
export const isValidUrl = (s: string) => {
  try {
    return /^https?:$/.test(new URL(s).protocol);
  } catch {
    return false;
  }
};
export const DEFAULT_MAX_POST_LENGTH = 280;
const segmenter = new Intl.Segmenter("ja");
export const graphemeLength = (s: string) => {
  let n = 0;
  for (const x of segmenter.segment(s)) if (x) n++;
  return n;
};
export const isValidPostContent = (s: string, max: number) => {
  const n = graphemeLength(s.trim());
  return n > 0 && n <= max;
};
