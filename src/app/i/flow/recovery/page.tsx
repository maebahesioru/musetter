import type { Metadata } from "next";
import RecoveryContent from "./RecoveryContent";

export const metadata: Metadata = {
  title: "2段階認証の解除",
};

export default async function RecoveryPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const token = typeof sp?.token === "string" ? sp.token : undefined;

  return <RecoveryContent token={token} />;
}
