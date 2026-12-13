"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Feed } from "@/components/feed/Feed";
import { useAuth } from "@/lib/context/AuthContext";

export default function HomeContent() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        router.push("/");
      }
    }
  }, [isLoading, isAuthenticated, router]);

  return <Feed />;
}
