"use client";

import { useEffect, useState } from "react";

// 投稿文字数の上限。サーバーの system_settings.max_post_length を /api/config から取得し、
// 取得できない場合は既定の 280 を使う。
export const DEFAULT_CLIENT_MAX_POST_LENGTH = 280;

export function useMaxPostLength(): number {
  const [maxPostLength, setMaxPostLength] = useState(DEFAULT_CLIENT_MAX_POST_LENGTH);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/config", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const value = data.maxPostLength;
        if (typeof value === "number" && Number.isFinite(value) && value > 0) {
          setMaxPostLength(Math.floor(value));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return maxPostLength;
}
