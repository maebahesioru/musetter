"use client";

import { ChevronRight, Palette, Keyboard, ArrowLeft } from "lucide-react";
import Link from "next/link";

const accessibilityItems = [
  {
    icon: Palette,
    title: "表示",
    description: "フォントサイズ、色、背景を管理します。このブラウザのすべてのXアカウントにこの設定が適用されます。",
    href: "/settings/accessibility/display",
  },
  {
    icon: Keyboard,
    title: "キーボードショートカット",
    description: "",
    href: "/settings/accessibility/shortcuts",
  },
];

export default function AccessibilitySettingsPage() {
  return (
    <div className="flex-1 border-r border-border max-w-[600px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-4 px-4 py-3">
          <Link href="/settings" className="md:hidden p-1 rounded-full hover:bg-secondary/50">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h2 className="text-xl font-bold">アクセシビリティ、表示、言語</h2>
        </div>
        <p className="px-4 pb-3 text-sm text-muted-foreground">
          Xコンテンツの表示方法を管理します。
        </p>
      </div>

      <div className="flex flex-col">
        {accessibilityItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
          >
            <item.icon className="h-5 w-5 text-muted-foreground flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-medium">{item.title}</p>
              {item.description && (
                <p className="text-sm text-muted-foreground">{item.description}</p>
              )}
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          </Link>
        ))}
      </div>
    </div>
  );
}
