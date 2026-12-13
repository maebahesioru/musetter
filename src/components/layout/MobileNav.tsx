"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { Home, Search, Bell, Mail, Coins } from "lucide-react";
import { useEffect, useState } from "react";

export function MobileNav() {
  const pathname = usePathname();
  const [username, setUsername] = useState<string | null>(null);
  const [notificationCount, setNotificationCount] = useState(0);

  useEffect(() => {
    const storedUsername = localStorage.getItem("username");
    const userId = localStorage.getItem("userId");
    setUsername(storedUsername);

    if (userId) {
      fetch(`/api/notifications/unread?userId=${userId}`)
        .then((res) => res.json())
        .then((data) => setNotificationCount(data.count || 0))
        .catch(() => {});
    }
  }, [pathname]);

  const navItems = [
    { icon: Home, href: "/home", label: "ホーム" },
    { icon: Search, href: "/explore", label: "検索" },
    { icon: Bell, href: "/notifications", label: "通知", badge: notificationCount },
    { icon: Mail, href: "/messages", label: "メッセージ" },
    { icon: Coins, href: "/wallet", label: "コイン" },
  ];

  const isActive = (href: string) => {
    if (href === "/home") return pathname === "/home" || pathname === "/";
    return pathname.startsWith(href);
  };

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-background border-t border-border md:hidden">
      <div className="flex items-center justify-around h-14">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-label={item.label}
            className={`flex flex-col items-center justify-center flex-1 h-full relative ${
              isActive(item.href) ? "text-foreground" : "text-muted-foreground"
            }`}
          >
            <div className="relative">
              <item.icon className={`h-6 w-6 ${isActive(item.href) ? "stroke-[2.5]" : ""}`} aria-hidden="true" />
              {item.badge && item.badge > 0 && (
                <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-primary text-[10px] font-bold text-white flex items-center justify-center" aria-label={`${item.badge}件の未読`}>
                  {item.badge > 9 ? "9+" : item.badge}
                </span>
              )}
            </div>
          </Link>
        ))}
      </div>
    </nav>
  );
}
