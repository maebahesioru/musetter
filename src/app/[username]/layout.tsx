import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";

export default function ProfileLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-r border-border min-h-screen">
        {children}
      </main>
      <RightSidebar />
    </div>
  );
}
