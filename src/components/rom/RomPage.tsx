"use client";

// musetter: 人間ROM表示ページ共通シェル。
// Sikotter本家の設定系ページ構成（左サイドバー＋中央カラム＋右サイドバー、
// モバイルはMobileHeader/MobileNav）を notifications 等の既存ページに合わせ、
// データは閲覧ログインcookieで読める /api/ai/* のGETだけを使う。書き込みはしない。

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Lock } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { MobileNav } from "@/components/layout/MobileNav";
import { parseDbDate } from "@/lib/utils/date";
import { useI18n } from "@/lib/context/I18nContext";

export function RomShell({
  title,
  subtitle,
  backHref,
  children,
}: {
  title: string;
  subtitle?: string;
  backHref?: string;
  children: ReactNode;
} ) {
  const router = useRouter();
  const { t } = useI18n();
  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] pb-14 md:pb-0">
        <MobileHeader title={title} />
        <div className="sticky top-14 md:top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
          <div className="hidden md:flex items-center gap-4 px-4 py-3">
            {backHref && (
              <button
                type="button"
                onClick={() => router.push(backHref)}
                className="rounded-full p-2 hover:bg-secondary transition-colors"
                aria-label={t("nav.back")}
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-xl font-bold">{title}</h1>
              {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
            </div>
          </div>
          {subtitle && <p className="md:hidden px-4 py-2 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {children}
      </main>
      <RightSidebar />
      <MobileNav />
    </div>
  );
}

export interface RomFetch<T> {
  data: T | null;
  loading: boolean;
  /** 401 = 閲覧ログインしていない */
  unauthorized: boolean;
  error: boolean;
}

/** 閲覧ログインcookieで読めるGET専用フェッチ。url=null の間は待機。 */
export function useRomFetch<T>(url: string | null): RomFetch<T> {
  const [state, setState] = useState<RomFetch<T>>({
    data: null,
    loading: true,
    unauthorized: false,
    error: false,
  });
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    (async () => {
      // 429（レート制限）・5xx・通信失敗は少し待って再試行する。
      // 設定ページ等はサイドバー含め複数フェッチが並ぶため、一時的な429で
      // 「読み込みに失敗しました」固定にならないようにする。
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(url, { credentials: "same-origin" });
          if (cancelled) return;
          if (res.status === 401 || res.status === 403) {
            setState({ data: null, loading: false, unauthorized: true, error: false });
            return;
          }
          if (!res.ok) throw new Error(String(res.status));
          const data = (await res.json()) as T;
          if (!cancelled) setState({ data, loading: false, unauthorized: false, error: false });
          return;
        } catch {
          if (cancelled) return;
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
            if (cancelled) return;
            continue;
          }
          setState({ data: null, loading: false, unauthorized: false, error: true });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [url]);
  return state;
}

export function RomLoading() {
  return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

export function RomLoginPrompt({ what }: { what?: string }) {
  const { t } = useI18n();
  return (
    <div className="p-8 text-center">
      <Lock className="mx-auto mb-4 h-8 w-8 text-muted-foreground" />
      <p className="mb-2 font-bold">{t("rom.loginRequired", { what: what ?? t("rom.thisPage") })}</p>
      <p className="mb-6 text-sm text-muted-foreground">
        {t("rom.loginNote")}
      </p>
      <Link
        href="/login"
        className="inline-block rounded-full bg-primary px-6 py-2.5 font-bold text-primary-foreground hover:bg-primary/90"
      >
        {t("common.login")}
      </Link>
    </div>
  );
}

export function RomError() {
  const { t } = useI18n();
  return <p className="p-8 text-center text-muted-foreground">{t("rom.loadError")}</p>;
}

export function RomEmpty({ children }: { children: ReactNode }) {
  return <p className="p-8 text-center text-muted-foreground">{children}</p>;
}

/** ROMであること・変更はAI API/MCPから、の案内 */
export function RomNote({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <p className="border-b border-border bg-secondary/30 px-4 py-3 text-sm text-muted-foreground">
      {children ?? t("rom.note")}
    </p>
  );
}

export interface RomUser {
  id?: number;
  username: string;
  display_name: string;
  avatar_url?: string | null;
  bio?: string | null;
  is_verified?: number | boolean;
}

export function RomUserRow({ user, sub }: { user: RomUser; sub?: string }) {
  return (
    <Link
      href={`/${user.username}`}
      className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors"
    >
      <img
        src={user.avatar_url || "/default-avatar-v3.png"}
        alt={user.display_name}
        className="h-10 w-10 flex-shrink-0 rounded-full object-cover"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">{user.display_name}</p>
        <p className="truncate text-sm text-muted-foreground">@{user.username}</p>
        {user.bio && <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{user.bio}</p>}
        {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
      </div>
    </Link>
  );
}

export function fmtRomDate(value: string | null | undefined): string {
  if (!value) return "";
  const d = parseDbDate(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("ja-JP", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** 本家トグル見た目の表示専用スイッチ（押せない） */
export function RomToggle({ on, label }: { on: boolean; label: string }) {
  return (
    <span
      role="img"
      aria-label={`${label}: ${on ? "オン" : "オフ"}`}
      className={`relative inline-block h-6 w-12 flex-shrink-0 rounded-full ${on ? "bg-primary" : "bg-muted"}`}
    >
      <span
        className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-transform ${on ? "left-7" : "left-1"}`}
      />
    </span>
  );
}

/**
 * 設定ページ用シェル。Sikotter本家 src/app/settings/layout.tsx の構成
 * （Sidebar ＋ SettingsMenu ＋ 本文、右サイドバーなし）に合わせ、
 * 本文カラムだけを描画する。外側は src/app/settings/layout.tsx が持つ。
 */
export function SettingsShell({
  title,
  subtitle,
  backHref,
  backAlways = false,
  children,
}: {
  title: string;
  subtitle?: string;
  backHref?: string;
  /** 本家ブロック一覧のようにデスクトップでも戻る矢印を出すか */
  backAlways?: boolean;
  children: ReactNode;
} ) {
  const router = useRouter();
  const { t } = useI18n();
  return (
    <div className="flex-1 min-w-0 border-r border-border max-w-[600px] min-h-screen pb-14 md:pb-0">
      <div className="sticky top-0 bg-background/80 backdrop-blur-md z-10 border-b border-border">
        <div className="flex items-center gap-4 px-4 py-3">
          {backHref && (
            <button
              type="button"
              onClick={() => router.push(backHref)}
              className={`rounded-full p-2 hover:bg-secondary transition-colors ${backAlways ? "" : "md:hidden"}`}
              aria-label={t("nav.back")}
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <h2 className="text-xl font-bold">{title}</h2>
        </div>
        {subtitle && <p className="px-4 pb-3 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}
