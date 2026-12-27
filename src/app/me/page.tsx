"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { reconcileViewAccount } from "@/lib/viewAccount";

export default function MeRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    void reconcileViewAccount().then((a) => router.replace("/" + (a?.username ?? "login")));
  }, [router]);
  return null;
}
