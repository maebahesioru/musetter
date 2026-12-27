"use client";

import { useEffect, useState } from "react";

import type { GET as UserRoute } from "@/app/api/users/[id]/route";
import { getJson } from "@/lib/apiAuth";

import { MobileDrawer } from "./MobileDrawer";

export function MobileHeader({ title }: { title?: string }) {
  const [open, setOpen] = useState(false),
    [avatar, setAvatar] = useState<string | null>(null);
  useEffect(() => {
    const cached = sessionStorage.user_avatar,
      { userId } = localStorage;
    // oxlint-disable-next-line react/set-state-in-effect
    if (cached) setAvatar(cached);
    else if (userId)
      getJson<typeof UserRoute>("/api/users/" + userId)
        .then((d) => {
          if (d?.avatar_url) setAvatar((sessionStorage.user_avatar = d.avatar_url));
        })
        .catch(() => {});
  }, []);
  return (
    <>
      <header className="sticky top-0 z-40 flex items-center justify-between h-14 px-4 border-b border-border bg-background/80 backdrop-blur-md md:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center justify-center w-10 h-10 rounded-full overflow-hidden hover:opacity-80 transition-opacity"
          aria-label="メニューを開く"
        >
          <img
            src={avatar || "/default-avatar-v3.png"}
            alt="プロフィール"
            className="w-8 h-8 rounded-full object-cover"
          />
        </button>
        <div className="flex-1 flex items-center justify-center">
          {title ? (
            <h1 className="font-bold text-lg">{title}</h1>
          ) : (
            <img src="/logo.png" alt="Musetter" className="h-7 w-7" />
          )}
        </div>
        <div className="w-10 flex items-center justify-end" />
      </header>
      <MobileDrawer isOpen={open} onClose={() => setOpen(false)} />
    </>
  );
}
