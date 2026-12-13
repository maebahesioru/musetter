/**
 * 金額入力を厳密な整数として解釈する。
 * parseInt は "1.5" → 1、"1e3" → 1 のように黙って切り捨てるため、
 * 金額入力では数字のみの文字列以外を受け付けない。
 */
export function parseIntegerAmount(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  const raw = typeof input === 'number' ? String(input) : input.trim();
  if (!/^[0-9]+$/.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) return null;
  return value;
}
