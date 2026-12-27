"use client";

import { ArrowLeft, Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { Avatar, NOTE } from "@/components/base";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { NARROW, PAD, Shell } from "@/components/Shell";
import { json, type Payload, type Route } from "@/lib/apiAuth";
import type { Author } from "@/lib/contentTypes";
import { useI18n } from "@/lib/context/I18nContext";
import { parseDbDate } from "@/lib/utils/date";

type Head = { title: string; subtitle?: string; back?: string; children: ReactNode };
const RomBack = ({ to, c }: { to: string; c: string }) => {
  const router = useRouter(),
    { t } = useI18n();
  return (
    <button
      type="button"
      onClick={() => router.push(to)}
      className={"rounded-full p-2 hover:bg-secondary transition-colors" + c}
      aria-label={t("nav.back")}
    >
      <ArrowLeft className="h-5 w-5" />
    </button>
  );
};
export const RomShell = ({ title, subtitle, back = "/home", children }: Head) => (
  <Shell nav main={NARROW + PAD}>
    <MobileHeader title={title} />
    <div className="sticky top-14 md:top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
      <div className="hidden md:flex items-center gap-4 px-4 py-3">
        <RomBack to={back} c="" />
        <div className="min-w-0">
          <h1 className="text-xl font-bold">{title}</h1>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      {subtitle && <p className="md:hidden px-4 py-2 text-sm text-muted-foreground">{subtitle}</p>}
    </div>
    {children}
  </Shell>
);
export const SettingsShell = ({ title, subtitle, back = "/settings", children }: Head) => (
  <div className="flex-1 min-w-0 border-r border-border max-w-[600px] min-h-screen pb-14 md:pb-0">
    <div className="sticky top-0 bg-background/80 backdrop-blur-md z-10 border-b border-border">
      <div className="flex items-center gap-4 px-4 py-3">
        <RomBack to={back} c={back === "/settings" ? " md:hidden" : " "} />
        <h2 className="text-xl font-bold">{title}</h2>
      </div>
      {subtitle && <p className="px-4 pb-3 text-sm text-muted-foreground">{subtitle}</p>}
    </div>
    {children}
  </div>
);
export const RomNote = ({ children }: { children?: ReactNode }) => {
  const { t } = useI18n();
  return (
    <p className="border-b border-border bg-secondary/30 px-4 py-3 text-sm text-muted-foreground">
      {children ?? t("rom.note")}
    </p>
  );
};
export const useRom = <R extends Route>(url: string | null) => {
  type T = Payload<R>;
  const { t } = useI18n(),
    [{ data, loading, denied }, setState] = useState<{
      data?: T;
      loading?: boolean;
      denied?: boolean;
    }>({ loading: true });
  useEffect(() => {
    if (!url) return;
    let live = true;
    const load = async (n: number): Promise<void> => {
      try {
        const res = await fetch(url, { credentials: "same-origin" }),
          refused = res.status === 401 || res.status === 403;
        if (!res.ok && !refused) throw new Error("HTTP " + res.status);
        const next = refused ? { denied: true } : { data: await json<T>(res) };
        if (live) setState(next);
      } catch {
        if (!live) return;
        if (n === 3) return setState({});
        await new Promise((r) => setTimeout(r, 1200 * n));
        if (live) return load(n + 1);
      }
    };
    void load(1);
    return () => {
      live = false;
    };
  }, [url]);
  return {
    data,
    denied,
    gate: (what: string, view: (data: T) => ReactNode, soft?: boolean) =>
      loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : denied ? (
        <div className="p-8 text-center">
          <Lock className="mx-auto mb-4 h-8 w-8 text-muted-foreground" />
          <p className="mb-2 font-bold">{t("rom.loginRequired", { what })}</p>
          <p className="mb-6 text-sm text-muted-foreground">{t("rom.loginNote")}</p>
          <Link
            href="/login"
            className="inline-block rounded-full bg-primary px-6 py-2.5 font-bold text-primary-foreground hover:bg-primary/90"
          >
            {t("common.login")}
          </Link>
        </div>
      ) : data || soft ? (
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        view(data as T)
      ) : (
        <p className={NOTE}>{t("rom.loadError")}</p>
      ),
  };
};
export const RomList = <T,>({
  of,
  empty,
  children,
}: {
  of: T[];
  empty: string;
  children: (x: T) => ReactNode;
}) =>
  of.length ? (
    <div className="divide-y divide-border">{of.map(children)}</div>
  ) : (
    <p className={NOTE}>{empty}</p>
  );
export const userRow = (u: Author, sub: string, key: string | number = u.username) => (
  <Link
    key={key}
    href={"/" + u.username}
    className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors"
  >
    <Avatar
      src={u.avatar_url}
      alt={u.display_name}
      c="h-10 w-10 flex-shrink-0 rounded-full object-cover"
    />
    <div className="min-w-0 flex-1">
      <p className="truncate font-bold">{u.display_name}</p>
      <p className="truncate text-sm text-muted-foreground">@{u.username}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
    </div>
  </Link>
);
export const romDate = (s: string | null) =>
  s &&
  parseDbDate(s).toLocaleString("ja-JP", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export const RomToggle = ({ on, label }: { on: boolean; label: string }) => (
  <span
    role="img"
    aria-label={`${label}: ${on ? "オン" : "オフ"}`}
    className={
      "relative inline-block h-6 w-12 flex-shrink-0 rounded-full " +
      (on ? "bg-primary" : "bg-muted")
    }
  >
    <span
      className={
        "absolute top-1 h-4 w-4 rounded-full bg-white transition-transform " +
        (on ? "left-7" : "left-1")
      }
    />
  </span>
);
