"use client";

/**
 * 表示設定（フォントサイズ・アクセントカラー）を実際の DOM に反映する。
 * localStorage に保存するだけでは見た目が変わらないため、
 * 設定ページと起動時の inline script（src/app/layout.tsx）の双方から同じ値を使う。
 */

export const DEFAULT_FONT_SIZE = "base";
export const DEFAULT_ACCENT_COLOR = "blue";

/** ルート要素の font-size（rem 基準なので Tailwind の rem 指定がまとめて拡縮する） */
export const FONT_SIZE_SCALE: Record<string, string> = {
  xs: "87.5%",
  sm: "93.75%",
  base: "100%",
  lg: "112.5%",
  xl: "125%",
};

/** --primary に入れる HSL 3値（globals.css と同じ "H S% L%" 形式）と前景色 */
export const ACCENT_COLORS: Record<string, { primary: string; foreground: string }> = {
  blue: { primary: "221.2 83.2% 53.3%", foreground: "210 40% 98%" },
  yellow: { primary: "47.9 95.8% 53.1%", foreground: "222.2 47.4% 11.2%" },
  pink: { primary: "330.4 81.2% 60.4%", foreground: "210 40% 98%" },
  purple: { primary: "270.7 91% 65.1%", foreground: "210 40% 98%" },
  orange: { primary: "24.6 95% 53.1%", foreground: "222.2 47.4% 11.2%" },
  green: { primary: "142.1 70.6% 45.3%", foreground: "222.2 47.4% 11.2%" },
};

export function applyFontSize(size: string): void {
  if (typeof document === "undefined") return;
  const id = Object.prototype.hasOwnProperty.call(FONT_SIZE_SCALE, size) ? size : DEFAULT_FONT_SIZE;
  const root = document.documentElement;
  root.setAttribute("data-font-size", id);
  root.style.fontSize = FONT_SIZE_SCALE[id];
}

export function applyAccentColor(color: string): void {
  if (typeof document === "undefined") return;
  const id = Object.prototype.hasOwnProperty.call(ACCENT_COLORS, color) ? color : DEFAULT_ACCENT_COLOR;
  const { primary, foreground } = ACCENT_COLORS[id];
  const root = document.documentElement;
  root.setAttribute("data-accent-color", id);
  root.style.setProperty("--primary", primary);
  root.style.setProperty("--ring", primary);
  root.style.setProperty("--primary-foreground", foreground);
}
