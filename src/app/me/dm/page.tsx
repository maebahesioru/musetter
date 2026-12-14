import { redirect } from "next/navigation";

// 旧・簡素UIは廃止し、Sikotter本家のメッセージ画面へ送る
export default function MeDmRedirectPage() {
  redirect("/messages");
}
