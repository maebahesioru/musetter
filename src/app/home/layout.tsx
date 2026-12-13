import { Suspense } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { MobileNav } from "@/components/layout/MobileNav";

// RightSidebarのスケルトン
function RightSidebarSkeleton() {
  return (
    <aside className="sticky top-0 h-screen w-[400px] min-w-[400px] flex-shrink-0 flex-col gap-4 border-l border-border px-4 py-2 hidden lg:flex">
      <div className="py-2">
        <div className="w-full h-12 rounded-full bg-secondary/50 animate-pulse" />
      </div>
      <div className="rounded-2xl border border-border bg-background p-4">
        <div className="h-6 w-32 bg-secondary/50 rounded animate-pulse mb-4" />
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 bg-secondary/30 rounded animate-pulse" />
          ))}
        </div>
      </div>
    </aside>
  );
}

export default function HomeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-r border-border min-h-screen pb-14 md:pb-0">
        {children}
      </main>
      <Suspense fallback={<RightSidebarSkeleton />}>
        <RightSidebar />
      </Suspense>
      <MobileNav />
    </div>
  );
}
