const pick = (map: Record<string, string>) => (key?: string | null) => map[key ?? ""];
export const nameColor = pick({
  gold: "text-yellow-500",
  blue: "text-sky-500",
  pink: "text-pink-500",
  purple: "text-purple-500",
  red: "text-red-500",
  green: "text-emerald-500",
  rainbow: "bg-gradient-to-r from-red-500 via-yellow-500 to-blue-500 bg-clip-text text-transparent",
  orange: "text-orange-500",
  cyan: "text-cyan-500",
  sunset:
    "bg-gradient-to-r from-orange-500 via-pink-500 to-purple-600 bg-clip-text text-transparent",
  teal: "text-teal-500",
  lime: "text-lime-500",
  aurora:
    "bg-gradient-to-r from-teal-400 via-emerald-400 to-violet-500 bg-clip-text text-transparent",
  coral: "text-rose-400",
  sakura: "text-pink-400",
  midnight:
    "bg-gradient-to-r from-indigo-400 via-slate-500 to-indigo-900 bg-clip-text text-transparent",
});
const badge = pick({
  gold: "text-yellow-500 fill-yellow-500",
  gray: "text-gray-400 fill-gray-400",
  purple: "text-purple-500 fill-purple-500",
  pink: "text-pink-500 fill-pink-500",
  green: "text-emerald-500 fill-emerald-500",
});
export const badgeColor = (key?: string | null) => badge(key) ?? "text-[#1d9bf0] fill-[#1d9bf0]";
const frame = pick({
  rainbow: "ring-fuchsia-400",
  gold: "ring-yellow-500",
  sakura: "ring-pink-300",
  snow: "ring-sky-200",
  flame:
    "ring-orange-500 shadow-[0_0_10px_rgba(249,115,22,0.7)] shadow-[0_0_18px_rgba(249,115,22,0.7)]",
  star: "ring-amber-400",
  heart: "ring-rose-400",
  ice: "ring-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.7)] shadow-[0_0_18px_rgba(103,232,249,0.7)]",
  moon: "ring-violet-300",
  lightning:
    "ring-yellow-300 shadow-[0_0_10px_rgba(253,224,71,0.8)] shadow-[0_0_18px_rgba(253,224,71,0.8)]",
  wave: "ring-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.7)] shadow-[0_0_18px_rgba(59,130,246,0.7)]",
  leaf: "ring-green-500",
  crown:
    "ring-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.8)] shadow-[0_0_20px_rgba(245,158,11,0.8)]",
  diamond:
    "ring-cyan-200 shadow-[0_0_12px_rgba(165,243,252,0.9)] shadow-[0_0_20px_rgba(165,243,252,0.9)]",
  sun: "ring-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.8)] shadow-[0_0_18px_rgba(252,211,77,0.8)]",
  comet:
    "ring-sky-300 shadow-[0_0_10px_rgba(125,211,252,0.8)] shadow-[0_0_18px_rgba(125,211,252,0.8)]",
});
export const avatarFrame = (key: string | null | undefined, ring: string, size: 1 | 2) => {
  const parts = frame(key)?.split(" ");
  return parts ? [ring, parts[0], ...parts.slice(size, size + 1)].join(" ") : "";
};
export const postGlow = pick({
  glow: "shadow-[inset_0_0_0_2px_rgba(250,204,21,0.7),0_0_12px_rgba(250,204,21,0.35)]",
  neon: "shadow-[inset_0_0_0_2px_rgba(34,211,238,0.8),0_0_14px_rgba(34,211,238,0.45)]",
  sakura: "shadow-[inset_0_0_0_2px_rgba(249,168,212,0.8),0_0_12px_rgba(249,168,212,0.4)]",
  gold: "shadow-[inset_0_0_0_2px_rgba(245,158,11,0.9),0_0_14px_rgba(245,158,11,0.5)]",
  ocean: "shadow-[inset_0_0_0_2px_rgba(14,165,233,0.8),0_0_12px_rgba(14,165,233,0.4)]",
  forest: "shadow-[inset_0_0_0_2px_rgba(16,185,129,0.8),0_0_12px_rgba(16,185,129,0.4)]",
  flame: "shadow-[inset_0_0_0_2px_rgba(249,115,22,0.9),0_0_14px_rgba(249,115,22,0.55)]",
  aurora: "shadow-[inset_0_0_0_2px_rgba(52,211,153,0.85),0_0_14px_rgba(139,92,246,0.5)]",
  midnight: "shadow-[inset_0_0_0_2px_rgba(99,102,241,0.85),0_0_12px_rgba(30,27,75,0.6)]",
});
const gift = pick({
  gift_flower: "花束",
  gift_cake: "ケーキ",
  gift_crown: "王冠",
  gift_coffee: "コーヒー",
  gift_star: "星",
  gift_diamond: "ダイヤモンド",
  gift_rocket: "ロケット",
  gift_trophy: "トロフィー",
  gift_balloon: "風船",
  gift_gem: "宝石",
  gift_book: "本",
  gift_castle: "城",
  gift_tea: "お茶",
  gift_plant: "観葉植物",
  gift_music: "音楽",
  gift_moon: "月",
  gift_galaxy: "銀河",
  gift_sushi: "寿司",
  gift_pizza: "ピザ",
  gift_onsen: "温泉",
  gift_island: "島",
  gift_universe: "宇宙",
});
export const giftText = (gifts: [string, number][]) =>
  gifts.map(([id, n]) => `${gift(id) ?? id} ×${n}`).join("、");
