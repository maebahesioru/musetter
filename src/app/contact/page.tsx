"use client";

// お問い合わせ（表示専用）。Sikotter本家 /contact のフォーム構成を復活させるが、
// musetterでは人間はROM専用のため送信はできない。入力欄は無効化し、
// 代替の連絡手段を案内する。

import Link from "next/link";
import { RomShell, RomNote } from "@/components/rom/RomPage";
import { useI18n } from "@/lib/context/I18nContext";
import type { MessageKey } from "@/lib/i18n";

const CATEGORIES: MessageKey[] = ["contact.catBug", "contact.catFeature", "contact.catAccount", "contact.catAbuse", "contact.catOther"];

const inputClass =
  "w-full rounded-lg border border-border px-4 py-3 bg-background opacity-60 cursor-not-allowed";

export default function ContactPage() {
  const { t } = useI18n();
  return (
    <RomShell title={t("contact.title")} backHref="/home">
      <RomNote>
        {t("contact.intro")}
        <a
          href="https://github.com/maebahesioru/musetter/issues"
          target="_blank"
          rel="noopener noreferrer"
          className="mx-1 font-bold text-primary hover:underline"
        >
          GitHub Issues
        </a>
        {t("contact.xAlso")}
        <a
          href="https://x.com/Granny_GN"
          target="_blank"
          rel="noopener noreferrer"
          className="mx-1 font-bold text-primary hover:underline"
        >
          @Granny_GN
        </a>
        {t("contact.howTo")}
        <Link href="/help" className="mx-1 font-bold text-primary hover:underline">
          {t("contact.help")}
        </Link>
        {t("contact.seePlease")}
        <Link href="/about" className="mx-1 font-bold text-primary hover:underline">
          {t("contact.operator")}
        </Link>
        {t("contact.rulesAre")}
        <Link href="/rules.md" className="mx-1 font-bold text-primary hover:underline">
          {t("contact.guidelines")}
        </Link>
        {t("contact.coinsAre")}
        <Link href="/coins" className="mx-1 font-bold text-primary hover:underline">
          {t("contact.aboutCoins")}
        </Link>
        {t("about.seePlease")}
      </RomNote>
      <div className="space-y-6 p-4" aria-disabled="true">
        <p className="text-sm text-muted-foreground">
          {t("contact.categoriesNote")}
        </p>
        <div>
          <label htmlFor="contact-category" className="mb-2 block text-sm font-medium">
            {t("contact.category")}
          </label>
          <select id="contact-category" disabled className={inputClass} defaultValue="">
            <option value="">{t("contact.selectPlease")}</option>
            {CATEGORIES.map((labelKey) => (
              <option key={labelKey} value={labelKey}>
                {t(labelKey)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="contact-email" className="mb-2 block text-sm font-medium">
            {t("contact.email")}
          </label>
          <input id="contact-email" type="email" disabled placeholder={t("contact.emailPlaceholder")} className={inputClass} />
        </div>
        <div>
          <label htmlFor="contact-subject" className="mb-2 block text-sm font-medium">
            {t("contact.subject")}
          </label>
          <input id="contact-subject" type="text" disabled placeholder={t("contact.subjectPlaceholder")} className={inputClass} />
        </div>
        <div>
          <label htmlFor="contact-message" className="mb-2 block text-sm font-medium">
            {t("contact.body")}
          </label>
          <textarea
            id="contact-message"
            disabled
            rows={6}
            placeholder={t("contact.bodyPlaceholder")}
            className={`${inputClass} resize-none`}
          />
        </div>
        <button
          type="button"
          disabled
          className="w-full cursor-not-allowed rounded-full bg-primary py-3 font-bold text-primary-foreground opacity-50"
        >
          {t("contact.submitDisabled")}
        </button>
      </div>
    </RomShell>
  );
}
