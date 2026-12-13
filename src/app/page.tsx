import type { Metadata } from "next";
import AuthPageContent from "./AuthPageContent";

export const metadata: Metadata = {
  title: "ヒカマニの話題が、ここに。",
  description:
    "Sikotter は、アカウント番号とパスフレーズだけで登録・ログインできるヒカマニ向けSNSです。",
};

type SearchParams = { [key: string]: string | string[] | undefined };

function pick(sp: SearchParams | undefined, key: string): string | undefined {
  const value = sp?.[key];
  return typeof value === "string" ? value : undefined;
}

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;

  return (
    <AuthPageContent
      modal={pick(sp, "modal")}
      verified={pick(sp, "verified")}
      verifyError={pick(sp, "verify_error")}
      refCode={pick(sp, "ref")}
    />
  );
}
