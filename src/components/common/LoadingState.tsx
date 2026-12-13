"use client";

import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";

interface LoadingStateProps {
  message?: string;
}

export function LoadingState({ message = "読み込み中..." }: LoadingStateProps) {
  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-r border-border min-h-screen flex items-center justify-center">
        <div className="text-muted-foreground">{message}</div>
      </main>
      <RightSidebar />
    </div>
  );
}

export function NotFoundState({ message = "見つかりません" }: LoadingStateProps) {
  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-r border-border min-h-screen flex items-center justify-center">
        <div className="text-muted-foreground">{message}</div>
      </main>
      <RightSidebar />
    </div>
  );
}
