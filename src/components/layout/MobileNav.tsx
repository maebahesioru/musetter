"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { Home, Search, Bell, Mail, User } from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/context/I18nContext";

export function MobileNav() {
  const pathname = usePathname();
  const { t } = useI18n();
  const [username, setUsername] = useState<string | null>(null);
  const [notificationCount, setNotificationCount] = useState(0);

  useEffect(() => {
    const storedUsername = localStorage.getItem("username");
    setUsername(storedUsername);

    fetch("/api/ai/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) {
          setUsername(data.user.username);
          setNotificationCount(data.unread_notifications || 0);
        }
      })
      .catch(() => {});
  }, [pathname]);

  const navItems = [
    { icon: Home, href: "/home", label: t("nav.home") },
    { icon: Search, href: "/explore", label: t("nav.search") },
    { icon: Bell, href: "/notifications", label: t("nav.notifications"), badge: notificationCount },
    { icon: Mail, href: "/messages", label: t("nav.messages") },
    { icon: User, href: username ? `/${username}` : "/login", label: t("nav.profile") },
  ];

  const isActive = (href: string) => {
    if (href === "/home") return pathname === "/home" || pathname === "/";
    return pathname.startsWith(href);
  };

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-background border-t border-border pb-[env(safe-area-inset-bottom)] md:hidden">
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
              {"badge" in item && !!item.badge && item.badge > 0 && (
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
