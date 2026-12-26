import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";

import { parseDbDate } from "./date";

export const ago = (s: string, addSuffix = false) =>
  formatDistanceToNow(parseDbDate(s), { locale: ja, addSuffix });
export const formatCount = (n: number) =>
  n >= 999950
    ? (n / 1e6).toFixed(1) + "M"
    : n >= 1e3
      ? (n / 1e3).toFixed(1) + "K"
      : n > 0
        ? String(n)
        : "";
export const formatDate = (s: string) => {
  const d = parseDbDate(s),
    h = d.getHours();
  return `${h >= 12 ? "午後" : "午前"}${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}・${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
};
export const formatTimeRemaining = (s: string) => {
  const ms = parseDbDate(s).getTime() - Date.now(),
    m = Math.floor(ms / 60000),
    h = Math.floor(m / 60),
    d = Math.floor(h / 24);
  return ms <= 0
    ? "終了"
    : "残り" + (d > 0 ? `${d}日${h % 24}時間` : h > 0 ? `${h}時間${m % 60}分` : m + "分");
};
