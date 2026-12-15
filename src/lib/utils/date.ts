/**
 * 日付ユーティリティ
 * SQLiteのCURRENT_TIMESTAMPはUTCで保存されるが、
 * タイムゾーン情報（Z）が付かないため、明示的にUTCとして扱う
 */

/**
 * DBから取得した日時文字列をDateオブジェクトに変換
 * UTCとして解釈する
 */
export function parseDbDate(dateString: string | null | undefined): Date {
  if (!dateString) return new Date();
  
  // すでにZが付いている場合はそのまま
  if (dateString.endsWith('Z')) {
    return new Date(dateString);
  }
  
  // ISO形式でない場合（スペース区切り）はTに変換
  const normalized = dateString.replace(' ', 'T');
  
  // UTCとして解釈するためにZを付加
  return new Date(normalized + 'Z');
}

/**
 * 現在時刻をUTC ISO文字列で取得（DB保存用）
 */

/**
 * 日時をDB保存用のフォーマットに変換
 */
export function toDbFormat(date: Date): string {
  return date.toISOString().replace('T', ' ').replace('Z', '');
}

/**
 * クライアント（datetime-local 等）由来の日時文字列を Date に変換する。
 * タイムゾーン指定が無い場合は日本時間（UTC+9）として解釈する。
 * サーバの TZ が UTC の場合 new Date("YYYY-MM-DDTHH:mm") は 9 時間ずれて解釈される。
 * 不正な値は null を返す。
 */
export function parseClientDateTime(raw: string): Date | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  const naive = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (naive) {
    const iso = naive[1] + '-' + naive[2] + '-' + naive[3] + 'T' + naive[4] + ':' + naive[5] + ':' + (naive[6] ?? '00') + '+09:00';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    // 存在しない日付（2026-02-30等）はJSが繰り上げて受理するため、JSTで往復一致を確認する
    const jst = new Date(d.getTime() + 9 * 3600 * 1000);
    const ok = jst.getUTCFullYear() === Number(naive[1]) && jst.getUTCMonth() + 1 === Number(naive[2])
      && jst.getUTCDate() === Number(naive[3]) && jst.getUTCHours() === Number(naive[4])
      && jst.getUTCMinutes() === Number(naive[5]) && jst.getUTCSeconds() === Number(naive[6] ?? '00');
    return ok ? d : null;
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  // オフセット付きISOでも存在しない日付の繰り上がりを弾く（年月日部分をUTC換算で照合）
  const isoParts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})$/.exec(s);
  if (isoParts) {
    const offsetMin = isoParts[7] === 'Z' ? 0
      : (isoParts[7][0] === '-' ? -1 : 1) * (Number(isoParts[7].slice(1, 3)) * 60 + Number(isoParts[7].slice(-2)));
    const local = new Date(d.getTime() + offsetMin * 60000);
    const ok = local.getUTCFullYear() === Number(isoParts[1]) && local.getUTCMonth() + 1 === Number(isoParts[2])
      && local.getUTCDate() === Number(isoParts[3]) && local.getUTCHours() === Number(isoParts[4])
      && local.getUTCMinutes() === Number(isoParts[5]) && local.getUTCSeconds() === Number(isoParts[6] ?? '00');
    if (!ok) return null;
  }
  return d;
}
