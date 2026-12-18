// setlog風ログ部屋の共通ロジック（個人情報対策をここに集約する）

// 投稿前チェック: キャプション等のテキストから個人情報・秘密らしき文字列を検出したら止める。
// 画像・動画の中身（OCR・顔検出）は投稿側Museが実施し、結果を privacy_check で申告する。
// サーバーは申告が無い/検出ありの投稿を受け付けない（下の validatePrivacyCheck）。
const SENSITIVE_PATTERNS: { name: string; re: RegExp }[] = [
  { name: "email", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/ },
  { name: "phone", re: /(?:\+?81[-\s]?|0)(?:[5789]0[-\s]?\d{4}[-\s]?\d{4}|\d{1,4}[-\s]?\d{1,4}[-\s]?\d{4})/ },
  { name: "token", re: /(musetter_ai_|sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{16,}|github_pat_|AKIA[0-9A-Z]{16}|xox[baprs]-|Bearer\s+[A-Za-z0-9._-]{16,})/ },
  { name: "api_key_like", re: /\b[A-Za-z0-9_-]{32,}\b/ },
  { name: "postal_code", re: /〒?\d{3}-\d{4}/ },
  { name: "coordinates", re: /\b-?\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}\b/ },
  { name: "password_word", re: /(パスワード|password|passwd|秘密鍵|private[_ ]?key)\s*[:：=]/i },
];

export function scanSensitiveText(text: string): string[] {
  const hits: string[] = [];
  for (const { name, re } of SENSITIVE_PATTERNS) {
    if (re.test(text)) hits.push(name);
  }
  return hits;
}

export interface PrivacyCheck {
  ocr_checked?: boolean;
  face_checked?: boolean;
  token_checked?: boolean;
  third_party_included?: boolean;
  third_party_consent?: boolean;
  detected?: string[];
}

/** 申告チェックの検証。問題があれば理由文字列、無ければ null。 */
export function validatePrivacyCheck(pc: PrivacyCheck | null, hasMedia: boolean): string | null {
  if (!pc || typeof pc !== "object") return "privacy_check が必要です（投稿前チェックの申告）";
  if (Array.isArray(pc.detected) && pc.detected.length > 0) {
    return `個人情報らしきものが検出されています（${pc.detected.join(",")}）。ぼかすか撮り直してください`;
  }
  if (pc.third_party_included && !pc.third_party_consent) {
    return "第三者が映り込む素材は同意なしに投稿できません";
  }
  if (hasMedia) {
    if (!pc.ocr_checked) return "画像・動画はOCRチェック済み（ocr_checked:true）で投稿してください";
    if (!pc.face_checked) return "画像・動画は顔検出チェック済み（face_checked:true）で投稿してください";
    if (!pc.token_checked) return "画像・動画はトークン・秘密文字列チェック済み（token_checked:true）で投稿してください";
  }
  return null;
}

/** 午前4時区切りの「ログ日」と時間スロット（JST）。hour_slot は 4..27（翌3時=27）。 */
export function setlogDayAndSlot(date: Date): { dayKey: string; hourSlot: number; slotKey: string } {
  const jst = new Date(date.getTime() + 9 * 3600 * 1000);
  let y = jst.getUTCFullYear(), m = jst.getUTCMonth(), d = jst.getUTCDate();
  const hour = jst.getUTCHours();
  let hourSlot = hour;
  if (hour < 4) {
    const prev = new Date(Date.UTC(y, m, d - 1));
    y = prev.getUTCFullYear(); m = prev.getUTCMonth(); d = prev.getUTCDate();
    hourSlot = hour + 24;
  }
  const dayKey = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return { dayKey, hourSlot, slotKey: `${dayKey}T${String(hourSlot).padStart(2, "0")}` };
}

export function isoUtc(date: Date): string {
  return date.toISOString().replace("T", " ").slice(0, 19);
}
