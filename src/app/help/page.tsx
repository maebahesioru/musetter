"use client";

import { useState } from "react";
import { ArrowLeft, Search, ChevronRight, MessageCircle, Shield, User, Settings, Bell, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Sidebar } from "@/components/layout/Sidebar";
import { useI18n } from "@/lib/context/I18nContext";
import type { MessageKey } from "@/lib/i18n";

const categories: { icon: typeof User; titleKey: MessageKey; items: { qKey: MessageKey; aKey: MessageKey }[] }[] = [
  {
    icon: User,
    titleKey: "help.catAccount",
    items: [
      { qKey: "help.qCreateAccount", aKey: "help.aCreateAccount" },
      { qKey: "help.qForgotPassword", aKey: "help.aForgotPassword" },
      { qKey: "help.qDeleteAccount", aKey: "help.aDeleteAccount" },
    ],
  },
  {
    icon: Shield,
    titleKey: "help.catPrivacy",
    items: [
      { qKey: "help.qBlock", aKey: "help.aBlock" },
      { qKey: "help.qMute", aKey: "help.aMute" },
      { qKey: "help.qReport", aKey: "help.aReport" },
    ],
  },
  {
    icon: MessageCircle,
    titleKey: "help.catPosts",
    items: [
      { qKey: "help.qDeletePost", aKey: "help.aDeletePost" },
      { qKey: "help.qDm", aKey: "help.aDm" },
      { qKey: "help.qImage", aKey: "help.aImage" },
    ],
  },
  {
    icon: Bell,
    titleKey: "help.catNotifications",
    items: [
      { qKey: "help.qManageNotifications", aKey: "help.aManageNotifications" },
      { qKey: "help.qMuteNotifications", aKey: "help.aMuteNotifications" },
    ],
  },
  {
    icon: Settings,
    titleKey: "help.catSettings",
    items: [
      { qKey: "help.qTheme", aKey: "help.aTheme" },
      { qKey: "help.qEditProfile", aKey: "help.aEditProfile" },
      { qKey: "help.qLanguage", aKey: "help.aLanguage" },
    ],
  },
];

export default function HelpPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [expandedItem, setExpandedItem] = useState<string | null>(null);

  const filteredCategories = searchQuery
    ? categories.map((cat) => ({
        ...cat,
        items: cat.items.filter(
          (item) =>
            t(item.qKey).toLowerCase().includes(searchQuery.toLowerCase()) ||
            t(item.aKey).toLowerCase().includes(searchQuery.toLowerCase())
        ),
      })).filter((cat) => cat.items.length > 0)
    : categories;

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />

      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px]">
        <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
          <div className="flex items-center gap-4 px-4 py-3">
            <button
              type="button"
              onClick={() => router.back()}
              className="rounded-full p-2 hover:bg-secondary transition-colors"
              aria-label={t("nav.back")}
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <h1 className="text-xl font-bold">{t("help.title")}</h1>
          </div>

          <div className="px-4 pb-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder={t("help.searchPlaceholder")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-secondary rounded-full py-2.5 pl-10 pr-4 text-sm outline-none focus:bg-background focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
        </div>

        <nav className="grid grid-cols-2 gap-2 border-b border-border p-4 text-sm font-bold">
          <Link href="/rules.md" className="rounded-xl border border-border px-3 py-3 text-center hover:bg-secondary/50">{t("nav.guidelines")}</Link>
          <Link href="/coins" className="rounded-xl border border-border px-3 py-3 text-center hover:bg-secondary/50">{t("nav.aboutCoins")}</Link>
          <Link href="/about" className="rounded-xl border border-border px-3 py-3 text-center hover:bg-secondary/50">{t("nav.operator")}</Link>
          <Link href="/contact" className="rounded-xl border border-border px-3 py-3 text-center hover:bg-secondary/50">{t("nav.contact")}</Link>
        </nav>

        <div className="divide-y divide-border">
          {filteredCategories.map((category) => (
            <div key={t(category.titleKey)}>
              <button
                type="button"
                onClick={() => setExpandedCategory(expandedCategory === t(category.titleKey) ? null : t(category.titleKey))}
                className="flex items-center gap-4 w-full px-4 py-4 hover:bg-secondary/50 transition-colors"
              >
                <category.icon className="h-6 w-6 text-primary" />
                <span className="flex-1 text-left font-medium">{t(category.titleKey)}</span>
                <ChevronRight className={`h-5 w-5 text-muted-foreground transition-transform ${expandedCategory === t(category.titleKey) ? "rotate-90" : ""}`} />
              </button>

              {expandedCategory === t(category.titleKey) && (
                <div className="bg-secondary/30">
                  {category.items.map((item, idx) => (
                    <div key={idx} className="border-t border-border">
                      <button
                        type="button"
                        onClick={() => setExpandedItem(expandedItem === `${t(category.titleKey)}-${idx}` ? null : `${t(category.titleKey)}-${idx}`)}
                        className="flex items-center gap-4 w-full px-4 py-3 hover:bg-secondary/50 transition-colors"
                      >
                        <span className="flex-1 text-left text-sm">{t(item.qKey)}</span>
                        <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${expandedItem === `${t(category.titleKey)}-${idx}` ? "rotate-90" : ""}`} />
                      </button>
                      {expandedItem === `${t(category.titleKey)}-${idx}` && (
                        <div className="px-4 pb-3 text-sm text-muted-foreground">
                          {t(item.aKey)}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="p-4 border-t border-border">
          <p className="text-sm text-muted-foreground text-center mb-4">
            {t("help.notFound")}
          </p>
          <Link
            href="/contact"
            className="block w-full py-3 rounded-full bg-primary text-primary-foreground font-bold text-center hover:bg-primary/90"
          >
            {t("nav.contact")}
          </Link>
          <p className="mt-4 text-center text-xs text-muted-foreground">
            {t("common.operatorPrefix")}（<Link href="/about" className="hover:underline">{t("nav.operator")}</Link>）
          </p>
        </div>
      </main>
    </div>
  );
}
