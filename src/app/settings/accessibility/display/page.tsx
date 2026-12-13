"use client";

import { ArrowLeft, Check, Monitor, Sun, Moon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import {
  applyAccentColor,
  applyFontSize,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_FONT_SIZE,
} from "@/lib/displayPrefs";

const fontSizes = [
  { id: "xs", label: "極小", size: "text-xs" },
  { id: "sm", label: "小", size: "text-sm" },
  { id: "base", label: "標準", size: "text-base" },
  { id: "lg", label: "大", size: "text-lg" },
  { id: "xl", label: "極大", size: "text-xl" },
];

const colors = [
  { id: "blue", color: "bg-blue-500", value: "#3b82f6" },
  { id: "yellow", color: "bg-yellow-500", value: "#eab308" },
  { id: "pink", color: "bg-pink-500", value: "#ec4899" },
  { id: "purple", color: "bg-purple-500", value: "#a855f7" },
  { id: "orange", color: "bg-orange-500", value: "#f97316" },
  { id: "green", color: "bg-green-500", value: "#22c55e" },
];

const backgrounds = [
  { id: "light", label: "デフォルト", bg: "bg-white", text: "text-black", icon: Sun },
  { id: "dim", label: "ダーク", bg: "bg-[#15202b]", text: "text-white", icon: Moon },
  { id: "dark", label: "ブラック", bg: "bg-black", text: "text-white", icon: Monitor },
] as const;

type Theme = "light" | "dim" | "dark";

function MirrorPostsToggle() {
  const [showMirrorPosts, setShowMirrorPosts] = useState(true);

  useEffect(() => {
    const saved = localStorage.getItem("showMirrorPosts");
    setShowMirrorPosts(saved !== "false"); // デフォルトは true
  }, []);

  const handleToggle = () => {
    const newValue = !showMirrorPosts;
    setShowMirrorPosts(newValue);
    localStorage.setItem("showMirrorPosts", String(newValue));
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-pressed={showMirrorPosts}
      className="w-full flex items-center justify-between p-4 rounded-xl border border-border hover:bg-secondary/50 transition-colors"
    >
      <div className="flex flex-col items-start">
        <span className="font-medium">X転載投稿を表示</span>
        <span className="text-sm text-muted-foreground">
          {showMirrorPosts ? "タイムラインに表示されます" : "タイムラインから非表示になります"}
        </span>
      </div>
      {/* iOS風トグルスイッチ */}
      <div 
        className={`relative w-[51px] h-[31px] rounded-full transition-all duration-300 ease-in-out ${
          showMirrorPosts ? "bg-[#34C759]" : "bg-[#e9e9eb] dark:bg-[#39393d]"
        }`}
      >
        <div 
          className={`absolute top-[2px] w-[27px] h-[27px] rounded-full bg-white shadow-md transition-all duration-300 ease-in-out ${
            showMirrorPosts ? "left-[22px]" : "left-[2px]"
          }`}
          style={{
            boxShadow: "0 3px 8px rgba(0, 0, 0, 0.15), 0 1px 1px rgba(0, 0, 0, 0.16)"
          }}
        />
      </div>
    </button>
  );
}

export default function DisplayPage() {
  const router = useRouter();
  const [theme, setThemeState] = useState<Theme>("light");
  const [fontSize, setFontSize] = useState("base");
  const [accentColor, setAccentColor] = useState("blue");

  useEffect(() => {
    const savedFontSize = localStorage.getItem("fontSize") || DEFAULT_FONT_SIZE;
    const savedAccentColor = localStorage.getItem("accentColor") || DEFAULT_ACCENT_COLOR;
    const savedTheme = (localStorage.getItem("background") as Theme) || "light";
    setFontSize(savedFontSize);
    setAccentColor(savedAccentColor);
    setThemeState(savedTheme);
  }, []);

  const handleFontSizeChange = (size: string) => {
    setFontSize(size);
    localStorage.setItem("fontSize", size);
    // 実際の画面に反映する（localStorage に書くだけでは何も変わらない）
    applyFontSize(size);
  };

  const handleAccentColorChange = (color: string) => {
    setAccentColor(color);
    localStorage.setItem("accentColor", color);
    // --primary / --ring を書き換えて全コンポーネントの配色を反映する
    applyAccentColor(color);
  };

  const handleBackgroundChange = (bg: Theme) => {
    setThemeState(bg);
    localStorage.setItem("background", bg);
    document.documentElement.setAttribute("data-theme", bg);
    
    // HTMLのclass属性も更新（Tailwind dark mode対応）
    if (bg === "light") {
      document.documentElement.classList.remove("dark");
    } else {
      document.documentElement.classList.add("dark");
    }
  };

  return (
    <div className="flex-1 border-r border-border max-w-[600px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-4 px-4 py-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="p-2 -ml-2 hover:bg-secondary rounded-full transition-colors"
            aria-label="戻る"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h2 className="text-xl font-bold">表示</h2>
        </div>
      </div>

      <div className="p-4">
        <p className="text-sm text-muted-foreground mb-6">
          これらの設定はこのブラウザのすべてのXアカウントに影響します。
        </p>

        {/* Preview */}
        <div className="border border-border rounded-xl p-4 mb-6">
          <div className="flex gap-3">
            <div className="w-10 h-10 rounded-full bg-primary flex-shrink-0"></div>
            <div>
              <div className="flex items-center gap-1">
                <span className="font-bold">X</span>
                <span className="text-muted-foreground">@X · 1分</span>
              </div>
              <p className={fontSizes.find(f => f.id === fontSize)?.size}>
                Xの中心は、あなたのような人々の会話をしています。
              </p>
            </div>
          </div>
        </div>

        {/* Font Size */}
        <section className="mb-8">
          <h3 className="font-bold mb-4">フォントサイズ</h3>
          <div className="flex items-center gap-2">
            <span className="text-xs">Aa</span>
            <div className="flex-1 flex items-center">
              {fontSizes.map((size, index) => (
                <button
                  type="button"
                  key={size.id}
                  onClick={() => handleFontSizeChange(size.id)}
                  aria-pressed={fontSize === size.id}
                  className="flex-1 flex items-center justify-center"
                  aria-label={`フォントサイズ: ${size.label}`}
                >
                  <div className="relative flex items-center w-full">
                    <div className={`h-1 flex-1 ${index === 0 ? 'rounded-l-full' : ''} ${index === fontSizes.length - 1 ? 'rounded-r-full' : ''} ${fontSizes.findIndex(f => f.id === fontSize) >= index ? 'bg-primary' : 'bg-secondary'}`}></div>
                    <div className={`absolute left-1/2 -translate-x-1/2 w-4 h-4 rounded-full border-2 ${fontSize === size.id ? 'bg-primary border-primary' : 'bg-background border-secondary'}`}></div>
                  </div>
                </button>
              ))}
            </div>
            <span className="text-xl">Aa</span>
          </div>
        </section>

        {/* Color */}
        <section className="mb-8">
          <h3 className="font-bold mb-4">色</h3>
          <div className="flex items-center justify-around">
            {colors.map((color) => (
              <button
                type="button"
                key={color.id}
                onClick={() => handleAccentColorChange(color.id)}
                aria-pressed={accentColor === color.id}
                className={`w-10 h-10 rounded-full ${color.color} flex items-center justify-center transition-transform hover:scale-110`}
                aria-label={`アクセントカラー: ${color.id}`}
              >
                {accentColor === color.id && (
                  <Check className="h-5 w-5 text-white" />
                )}
              </button>
            ))}
          </div>
        </section>

        {/* Mirror Posts */}
        <section className="mb-8">
          <h3 className="font-bold mb-4">X転載投稿</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Xから自動転載された投稿をタイムラインに表示するかどうかを設定します。
          </p>
          <MirrorPostsToggle />
        </section>

        {/* Background */}
        <section>
          <h3 className="font-bold mb-4">背景</h3>
          <div className="grid grid-cols-3 gap-2">
            {backgrounds.map((bg) => (
              <button
                type="button"
                key={bg.id}
                onClick={() => handleBackgroundChange(bg.id)}
                aria-pressed={theme === bg.id}
                className={`p-4 rounded-xl border-2 ${theme === bg.id ? 'border-primary' : 'border-transparent'} ${bg.bg} ${bg.text} transition-colors`}
              >
                <div className="flex items-center gap-2">
                  <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${theme === bg.id ? 'border-primary bg-primary' : 'border-muted-foreground'}`}>
                    {theme === bg.id && (
                      <Check className="h-3 w-3 text-white" />
                    )}
                  </div>
                  <span className="font-medium">{bg.label}</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
