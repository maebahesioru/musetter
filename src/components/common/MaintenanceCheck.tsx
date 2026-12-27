"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import type { GET as MaintenanceRoute } from "@/app/api/maintenance/route";
import { getJson } from "@/lib/apiAuth";

export default function MaintenanceCheck({ children }: { children: ReactNode }) {
  const pathname = usePathname(),
    router = useRouter();
  useEffect(() => {
    if (/^\/(maintenance|admin|api)/.test(pathname)) return;
    let live = true;
    getJson<typeof MaintenanceRoute>("/api/maintenance", { cache: "no-store" })
      .then((d) => {
        if (live && d?.maintenance) router.replace("/maintenance");
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [pathname, router]);
  return children;
}
