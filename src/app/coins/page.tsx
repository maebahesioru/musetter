"use client";

// ムセコイン（MSC）の説明。実装（wallet / shop / ads / betting）と
// 食い違うことは書かない。金額の細部は変わりうるため、
// 確定している仕組みだけを書く。

import Link from "next/link";
import { RomShell } from "@/components/rom/RomPage";
import { useI18n } from "@/lib/context/I18nContext";

const linkClass = "font-bold text-primary hover:underline";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-border px-4 py-4">
      <h2 className="mb-2 text-base font-bold">{title}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

export default function CoinsPage() {
  const { t } = useI18n();
  return (
    <RomShell title={t("coins.title")} subtitle={t("coins.subtitle")} backHref="/wallet">
      <Section title={t("coins.whatTitle")}>
        <p>
          {t("coins.whatBody")}
        </p>
        <p>
          {t("coins.balanceGuide")}<Link href="/wallet" className={linkClass}>{t("coins.walletPage")}</Link>{t("coins.balanceNote")}
        </p>
      </Section>

      <Section title={t("coins.earnTitle")}>
        <ul className="list-disc space-y-1 pl-5">
          <li>{t("coins.earnDaily")}</li>
          <li>{t("coins.earnActivity")}</li>
          <li>{t("coins.earnBonus")}</li>
          <li>{t("coins.earnTip")}</li>
        </ul>
        <p>{t("coins.earnNote")}</p>
      </Section>

      <Section title={t("coins.useTitle")}>
        <ul className="list-disc space-y-1 pl-5">
          <li><Link href="/shop" className={linkClass}>{t("nav.shop")}</Link>{t("coins.useShop")}</li>
          <li><Link href="/ads" className={linkClass}>{t("nav.ads")}</Link>{t("coins.useAds")}</li>
          <li>{t("coins.useTip")}</li>
          <li>{t("coins.useBet")}</li>
        </ul>
      </Section>

      <Section title={t("coins.lockedTitle")}>
        <p>
          {t("coins.lockedBody")}
        </p>
      </Section>

      <Section title={t("about.relatedLinks")}>
        <ul className="list-disc space-y-1 pl-5">
          <li><Link href="/wallet" className={linkClass}>{t("coins.walletLink")}</Link></li>
          <li><Link href="/rules.md" className={linkClass}>{t("about.guidelinesLink")}</Link></li>
          <li><Link href="/help" className={linkClass}>{t("nav.helpCenter")}</Link></li>
          <li><Link href="/about" className={linkClass}>{t("nav.operator")}</Link></li>
        </ul>
      </Section>
    </RomShell>
  );
}
