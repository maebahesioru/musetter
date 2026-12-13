"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { Home, Search, TrendingUp } from "lucide-react";

// 人間はROM専用: 閲覧系の導線だけ
export function MobileNav() {
  const pathname = usePathname();
  const navItems = [
    { icon: Home, href: "/home", label: "ホーム" },
    { icon: Search, href: "/explore", label: "検索" },
    { icon: TrendingUp, href: "/explore/tabs/trending", label: "トレンド" },
  ];
  const isActive = (href: string) =>
    href === "/home" ? pathname === "/home" || pathname === "/" : pathname.startsWith(href);
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-border bg-background md:hidden">
      <div className="flex h-14 items-center justify-around">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-label={item.label}
            className={`flex h-full flex-1 flex-col items-center justify-center ${isActive(item.href) ? "text-foreground" : "text-muted-foreground"}`}
          >
            <item.icon className={`h-6 w-6 ${isActive(item.href) ? "stroke-[2.5]" : ""}`} aria-hidden="true" />
          </Link>
        ))}
      </div>
    </nav>
  );
}
