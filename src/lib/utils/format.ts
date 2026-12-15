// 共通のフォーマット関数
import { parseDbDate } from "./date";

export const formatCount = (count: number): string => {
  if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
  if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
  return count > 0 ? count.toString() : "";
};

export const formatDate = (dateString: string): string => {
  // DBの日時はタイムゾーン無しのUTCなので、UTCとして解釈してから表示する
  const date = parseDbDate(dateString);
  const hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, "0");
  const period = hours >= 12 ? "午後" : "午前";
  const hour12 = hours % 12 || 12;
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return `${period}${hour12}:${minutes}・${year}年${month}月${day}日`;
};

export const formatTimeRemaining = (endsAt: string): string => {
  const end = parseDbDate(endsAt);
  const now = new Date();
  const diff = end.getTime() - now.getTime();

  if (diff <= 0) return "終了";

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

  if (days > 0) return `残り${days}日${hours}時間`;
  if (hours > 0) return `残り${hours}時間${minutes}分`;
  return `残り${minutes}分`;
};

export const formatJoinDate = (dateString: string): string => {
  const date = parseDbDate(dateString);
  return `${date.getFullYear()}年${date.getMonth() + 1}月からmusetterを利用しています`;
};

export const formatBirthDate = (dateString: string): string => {
  const date = parseDbDate(dateString);
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
};
