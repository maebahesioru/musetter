"use client";

// Sikotter本家 src/app/settings/layout.tsx の構成（Sidebar ＋ SettingsMenu ＋ 本文）。
// 本家は人間ログイン必須で未ログインならランディングへ戻すが、musetterは
// 閲覧ログイン（トークン）ROMのため、未ログイン時は各ページのログイン案内に任せる。

import { Sidebar } from "@/components/layout/Sidebar";
import { SettingsMenu } from "@/components/settings/SettingsMenu";
import { MobileNav } from "@/components/layout/MobileNav";

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <SettingsMenu />
      <main className="flex-1 min-w-0 min-h-screen">{children}</main>
      <MobileNav />
    </div>
  );
}
