export const isRecord = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
export const dig = (x: unknown, ...path: (string | number)[]) => {
  let v = x;
  for (const k of path) v = Array.isArray(v) ? v[Number(k)] : isRecord(v) ? v[k] : undefined;
  return v;
};
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
export const entry = <K extends string, V>(key: K, value: V) => ({ [key]: value }) as Record<K, V>;
export const strings = (x: unknown) =>
  Array.isArray(x) ? x.filter((v) => typeof v === "string") : [];
