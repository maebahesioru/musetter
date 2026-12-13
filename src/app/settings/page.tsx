"use client";

import { ChevronRight, User, Key, Download, Trash2 } from "lucide-react";
import Link from "next/link";
import { MobileHeader } from "@/components/layout/MobileHeader";

const accountItems = [
  {
    icon: User,
    title: "アカウント情報",
    description: "電話番号やメールアドレスなどのアカウント情報を確認できます。",
    href: "/settings/account/info",
  },
  {
    icon: Key,
    title: "パスワードを変更する",
    description: "パスワードはいつでも変更できます。",
    href: "/settings/account/password",
  },
  {
    icon: Download,
    title: "データのアーカイブをダウンロード",
    description: "アカウントに保存されている情報の種類を確認できます。",
    href: "/settings/account/download",
  },
  {
    icon: Trash2,
    title: "アカウント削除",
    description: "アカウントを削除する方法について説明します。",
    href: "/settings/account/deactivate",
  },
];

const settingsMenu = [
  { label: "アカウント", href: "/settings" },
  { label: "セキュリティとアカウントアクセス", href: "/settings/security" },
  { label: "プライバシーと安全", href: "/settings/privacy" },
  { label: "通知", href: "/settings/notifications" },
  { label: "アクセシビリティ、表示、言語", href: "/settings/accessibility" },
  { label: "予約投稿", href: "/settings/scheduled" },
  { label: "アナリティクス", href: "/settings/analytics" },
  { label: "その他のリソース", href: "/settings/resources" },
];

export default function SettingsPage() {
  return (
    <div className="flex-1 border-r border-border max-w-[600px]">
      {/* モバイル用メニュー */}
      <div className="md:hidden">
        <MobileHeader title="設定" />
        <nav className="flex flex-col">
          {settingsMenu.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center justify-between px-4 py-3 hover:bg-secondary/50 transition-colors ${
                item.href === "/settings" ? "bg-secondary/30" : ""
              }`}
            >
              <span className={item.href === "/settings" ? "font-bold" : ""}>{item.label}</span>
              <ChevronRight className="h-5 w-5 text-muted-foreground" />
            </Link>
          ))}
        </nav>
        
        {/* モバイルでもアカウント設定を表示 */}
        <div className="mt-4 border-t border-border pt-4">
          <h3 className="px-4 py-2 text-lg font-bold">アカウント設定</h3>
          <div className="flex flex-col">
            {accountItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
              >
                <item.icon className="h-5 w-5 text-muted-foreground flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="font-medium">{item.title}</p>
                  <p className="text-sm text-muted-foreground">{item.description}</p>
                </div>
                <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* デスクトップ用コンテンツ */}
      <div className="hidden md:block">
        <div className="sticky top-0 bg-background z-10 border-b border-border">
          <h2 className="px-4 py-3 text-xl font-bold">アカウント</h2>
          <p className="px-4 pb-3 text-sm text-muted-foreground">
            アカウントについての情報を確認したり、データのアーカイブをダウンロードしたり、アカウント停止オプションの詳細を確認したりできます。
          </p>
        </div>

        <div className="flex flex-col">
          {accountItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
            >
              <item.icon className="h-5 w-5 text-muted-foreground flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-medium">{item.title}</p>
                <p className="text-sm text-muted-foreground">{item.description}</p>
              </div>
              <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
