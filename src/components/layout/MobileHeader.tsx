"use client";

import { useState, useEffect } from "react";
import { MobileDrawer } from "./MobileDrawer";

interface MobileHeaderProps {
  title?: string;
  showLogo?: boolean;
  children?: React.ReactNode;
}

export function MobileHeader({ title, showLogo = false, children }: MobileHeaderProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    const cached = sessionStorage.getItem("user_avatar");
    if (cached) {
      setAvatarUrl(cached);
    } else {
      const userId = localStorage.getItem("userId");
      if (userId) {
        fetch(`/api/users/${userId}`)
          .then((r) => r.ok ? r.json() : null)
          .then((data) => {
            if (data?.avatar_url) {
              setAvatarUrl(data.avatar_url);
              sessionStorage.setItem("user_avatar", data.avatar_url);
            }
          })
          .catch(() => {});
      }
    }
  }, []);

  return (
    <>
      <header className="sticky top-0 z-40 flex items-center justify-between h-14 px-4 border-b border-border bg-background/80 backdrop-blur-md md:hidden">
        <button
          type="button"
          onClick={() => setIsDrawerOpen(true)}
          className="flex items-center justify-center w-10 h-10 rounded-full overflow-hidden hover:opacity-80 transition-opacity"
          aria-label="メニューを開く"
        >
          <img
            src={avatarUrl || "/default-avatar-v3.png"}
            alt="プロフィール"
            className="w-8 h-8 rounded-full object-cover"
          />
        </button>

        <div className="flex-1 flex items-center justify-center">
          {showLogo ? (
            <img src="/logo.png" alt="Musetter" className="h-7 w-7" />
          ) : title ? (
            <h1 className="font-bold text-lg">{title}</h1>
          ) : null}
        </div>

        <div className="w-10 flex items-center justify-end">
          {children}
        </div>
      </header>

      <MobileDrawer isOpen={isDrawerOpen} onClose={() => setIsDrawerOpen(false)} />
    </>
  );
}
