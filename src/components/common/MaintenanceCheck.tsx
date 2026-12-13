"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

const EXCLUDED_PATHS = ["/maintenance", "/admin", "/api"];

export default function MaintenanceCheck({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    // 除外パスはチェックしない
    if (EXCLUDED_PATHS.some(p => pathname.startsWith(p))) return;

    let cancelled = false;

    const checkMaintenance = async () => {
      try {
        const res = await fetch("/api/maintenance", { cache: "no-store" });
        const data = await res.json();

        if (!cancelled && data?.maintenance) {
          router.replace("/maintenance");
        }
      } catch {
        // 取得失敗時は通常会表示のまま
      }
    };

    checkMaintenance();

    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  // 常に子要素を描画する（SSR をブロックすると notFound() の 404 が失われ、
  // 全ページが初期 HTML 空のまま 200 で返る）
  return <>{children}</>;
}
