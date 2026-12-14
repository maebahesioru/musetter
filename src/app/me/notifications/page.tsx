import { redirect } from "next/navigation";

// 旧・簡素UIは廃止し、Sikotter本家の通知画面へ送る
export default function MeNotificationsRedirectPage() {
  redirect("/notifications");
}
