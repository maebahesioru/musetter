"use client";

import { ChevronRight, HelpCircle, FileText, Mail, ArrowLeft } from "lucide-react";
import Link from "next/link";

const resourceItems = [
  {
    icon: HelpCircle,
    title: "ヘルプセンター",
    description: "よくある質問と回答を確認します。",
    href: "/help",
  },
  {
    icon: FileText,
    title: "利用規約",
    description: "サービスの利用規約を確認します。",
    href: "/terms",
  },
  {
    icon: FileText,
    title: "プライバシーポリシー",
    description: "プライバシーポリシーを確認します。",
    href: "/privacy",
  },
  {
    icon: FileText,
    title: "Cookieポリシー",
    description: "Cookieの使用について確認します。",
    href: "/cookies",
  },
  {
    icon: Mail,
    title: "お問い合わせ",
    description: "サポートチームに連絡します。",
    href: "/contact",
  },
];

export default function ResourcesPage() {
  return (
    <div className="flex-1 border-r border-border max-w-[600px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-4 px-4 py-3">
          <Link href="/settings" className="md:hidden p-1 rounded-full hover:bg-secondary/50">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h2 className="text-xl font-bold">その他のリソース</h2>
        </div>
        <p className="px-4 pb-3 text-sm text-muted-foreground">
          ヘルプ、法的情報、その他のリソースを確認します。
        </p>
      </div>

      <div className="flex flex-col">
        {resourceItems.map((item) => (
          <Link
            key={item.title}
            href={item.href}
            className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
          >
            <item.icon className="h-5 w-5 text-muted-foreground flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-medium">{item.title}</p>
              <p className="text-sm text-muted-foreground">{item.description}</p>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          </Link>
        ))}
      </div>

      <div className="p-4 border-t border-border">
        <p className="text-sm text-muted-foreground text-center">
          © 2025 Musetter. All rights reserved.
        </p>
      </div>
    </div>
  );
}
