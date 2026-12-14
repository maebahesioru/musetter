import { redirect } from "next/navigation";

// 旧・簡素UIは廃止し、Sikotter本家のメッセージ画面（該当会話を開く）へ送る
export default async function MeDmDetailRedirectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/messages?c=${encodeURIComponent(id)}`);
}
