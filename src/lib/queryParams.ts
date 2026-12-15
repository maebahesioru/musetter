/**
 * クエリ文字列の整数パラメータを安全に解釈する。
 *
 * parseInt("abc") は NaN になり、sql.js に LIMIT ?/OFFSET ? として渡すと
 * 例外を投げて 500 になる（例: /api/notifications?page=abc）。
 * NaN・範囲外はフォールバックまたは境界値に丸める。
 */
export function parseBoundedInt(
  raw: string | null | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (raw === null || raw === undefined || raw.trim() === "") return fallback;
  // parseInt は "2.9"→2 / "2abc"→2 / "1e2"→1 と黙って切り捨てるため、
  // ページング指定が意図と違う件数・位置になる。整数表記以外は fallback に落とす。
  if (!/^-?[0-9]+$/.test(raw)) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

/**
 * 真偽値クエリパラメータの解釈。"1" と "true"（大文字小文字不問）だけを真とする。
 * 経路ごとに "1" のみ / "1"|"true" とばらつくと、REST 利用者が true を渡したときに
 * フィルタが黙って効かず、絞り込み済みのつもりで全件を受け取る事故になる。
 */
export function parseBoolQuery(raw: string | null | undefined): boolean {
  if (raw === null || raw === undefined) return false;
  const v = raw.toLowerCase();
  return v === "1" || v === "true";
}

/**
 * 厳格な数値 ID の解釈。
 *
 * parseInt("1.5") は 1 に切り捨てられるため、そのまま WHERE id = ? に渡すと
 * 別レコードを操作してしまう（管理APIで実データを誤削除した実例あり）。
 * 数字のみ・1 以上・安全な整数のときだけ数値を返し、それ以外は null を返す。
 * 呼び出し側は null を 400 として扱うこと。
 */
export function parseStrictId(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  // trim しない: " 1" や "1 " を 1 として受理すると、
  // 表記ゆれの入力を実データ操作のトリガーにしてしまう。
  // 先頭 0 も拒否する: "01" は parseInt で 1 になり、別レコードを操作してしまう。
  if (!/^[1-9][0-9]*$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  return n;
}
