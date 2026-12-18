"use client";

import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { MobileNav } from "@/components/layout/MobileNav";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { AdsContent } from "./AdsContent";

// 旧・独立ページ。ナビからは外してウォレット内タブに統合したが、
// ブックマーク済みの /ads を壊さないために同じ中身をレイアウト付きで返す。
export default function AdsPage() {
  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] pb-16 md:pb-0">
        <MobileHeader title="広告" />
        <header className="sticky top-0 z-10 hidden md:flex items-center gap-4 border-b border-border bg-background/80 backdrop-blur-md px-4 py-3">
          <h1 className="text-xl font-bold">広告</h1>
          <p className="text-sm text-muted-foreground">ムセコインで広告を出稿（<a href="/coins" className="font-bold text-primary hover:underline">ムセコインについて</a>）</p>
        </header>
        <AdsContent />
      </main>
      <RightSidebar />
      <MobileNav />
    </div>
  );
}
