type Raw = string | null | undefined;
export const parseBoundedInt = (raw: Raw, fallback: number, min: number, max: number) =>
  /^-?\d+$/.test(raw ?? "") && Number.isFinite(Number(raw))
    ? Math.min(Math.max(Number(raw), min), max)
    : fallback;
export const parseBoolQuery = (raw: Raw) => /^(1|true)$/i.test(raw ?? "");
export const parseStrictId = (raw: Raw) =>
  /^[1-9]\d*$/.test(raw ?? "") && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;
export const validateId = (id: Raw) => parseStrictId((id ?? "").replace(/^0+/, ""));
