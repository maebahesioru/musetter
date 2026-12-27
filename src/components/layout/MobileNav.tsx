"use client";

import { Bell, Home, Mail, Search, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import type { GET as AiMeRoute } from "@/app/api/ai/me/route";
import { getJson } from "@/lib/apiAuth";
import { useI18n } from "@/lib/context/I18nContext";

export function MobileNav() {
  const path = usePathname(),
    { t } = useI18n(),
    [name, setName] = useState<string | null>(null),
    [unread, setUnread] = useState(0);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setName(localStorage.username ?? null);
    getJson<typeof AiMeRoute>("/api/ai/me")
      .then((d) => {
        if (!d?.user) return;
        setName(d.user.username);
        setUnread(d.unread_notifications || 0);
      })
      .catch(() => {});
  }, [path]);
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-background border-t border-border pb-[env(safe-area-inset-bottom)] md:hidden">
      <div className="flex items-center justify-around h-14">
        {(
          [
            [Home, "/home", "home"],
            [Search, "/explore", "search"],
            [Bell, name ? "/notifications" : "/login", "notifications"],
            [Mail, name ? "/messages" : "/login", "messages"],
            [User, name ? "/" + name : "/login", "profile"],
          ] as const
        ).map(([Icon, href, key]) => {
          const on = href === "/home" ? path === "/home" || path === "/" : path.startsWith(href);
          return (
            <Link
              key={key}
              href={href}
              aria-label={t(`nav.${key}`)}
              className={`flex flex-col items-center justify-center flex-1 h-full relative ${on ? "text-foreground" : "text-muted-foreground"}`}
            >
              <div className="relative">
                <Icon className={`h-6 w-6 ${on ? "stroke-[2.5]" : ""}`} aria-hidden="true" />
                {key === "notifications" && unread > 0 && (
                  <span
                    className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-primary text-[10px] font-bold text-white flex items-center justify-center"
                    aria-label={unread + "件の未読"}
                  >
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
