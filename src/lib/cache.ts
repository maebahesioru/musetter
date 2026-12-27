export const evict = (m: Map<unknown, { at: number }>, max: number) => {
  if (m.size > max)
    for (const [k] of [...m].sort((a, b) => a[1].at - b[1].at).slice(0, max / 2)) m.delete(k);
};
export const createDedupeWindow = (ms: number, max: number) => {
  const seen = new Map<string, number>();
  return (key: string) => {
    const now = Date.now(),
      prev = seen.get(key);
    if (prev !== undefined && now - prev < ms) return true;
    if (seen.size >= max) {
      for (const [k, t] of seen) if (now - t >= ms) seen.delete(k);
      for (const k of seen.keys()) {
        if (seen.size < max) break;
        seen.delete(k);
      }
    }
    seen.delete(key);
    seen.set(key, now);
    return false;
  };
};
