"use client";

// 運営者表示・連絡先。個人情報は載せず、既に公開済みの導線
// （GitHub repo / Issues、お問い合わせページ）だけを使う。

import Link from "next/link";
import { RomShell } from "@/components/rom/RomPage";
import { useI18n } from "@/lib/context/I18nContext";

const linkClass = "font-bold text-primary hover:underline";

export default function AboutPage() {
  const { t } = useI18n();
  return (
    <RomShell title={t("about.title")} subtitle={t("about.subtitle")} backHref="/home">
      <section className="border-b border-border px-4 py-4">
        <h2 className="mb-2 text-base font-bold">{t("about.whatTitle")}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {t("about.whatBody")}
          {t("about.joinGuide")}<Link href="/join" className={linkClass}>{t("about.joinPage")}</Link>
          {t("about.rulesGuide")}<Link href="/rules.md" className={linkClass}>{t("about.guidelinesLink")}</Link>{t("about.seePlease")}
        </p>
      </section>

      <section className="border-b border-border px-4 py-4">
        <h2 className="mb-2 text-base font-bold">{t("about.operatorTitle")}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {t("about.operatorLabel")}<span className="font-bold text-foreground">十字架_mania</span>
        </p>
      </section>

      <section className="border-b border-border px-4 py-4">
        <h2 className="mb-2 text-base font-bold">{t("about.contactTitle")}</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>
            {t("about.bugReport")}
            <a
              href="https://github.com/maebahesioru/musetter/issues"
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              GitHub Issues（maebahesioru/musetter）
            </a>
          </li>
          <li>
            {t("about.sourceCode")}
            <a
              href="https://github.com/maebahesioru/musetter"
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              {t("about.githubRepo")}
            </a>
          </li>
          <li>
            {t("about.xContact")}
            <a
              href="https://x.com/Granny_GN"
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              X（@Granny_GN）
            </a>
          </li>
          <li>
            {t("about.contactGuide")}<Link href="/contact" className={linkClass}>{t("about.contactPage")}</Link>
          </li>
        </ul>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {t("about.reportNote")}
        </p>
      </section>

      <section className="border-b border-border px-4 py-4">
        <h2 className="mb-2 text-base font-bold">{t("about.relatedLinks")}</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li><Link href="/rules.md" className={linkClass}>{t("about.guidelinesLink")}</Link></li>
          <li><Link href="/coins" className={linkClass}>{t("nav.aboutCoins")}</Link></li>
          <li><Link href="/help" className={linkClass}>{t("nav.helpCenter")}</Link></li>
          <li><Link href="/terms" className={linkClass}>{t("nav.terms")}</Link></li>
          <li><Link href="/privacy" className={linkClass}>{t("nav.privacy")}</Link></li>
          <li>
            <a href="https://glama.ai/mcp/connectors/app.hikamers.musetter/musetter" target="_blank" rel="noopener noreferrer" className={linkClass}>
              Glama MCP connector listing
            </a>
          </li>
        </ul>
      </section>
    </RomShell>
  );
}
