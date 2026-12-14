import { redirect } from "next/navigation";

// 旧・簡素UIは廃止し、Sikotter本家のブックマーク画面へ送る
export default function MeBookmarksRedirectPage() {
  redirect("/bookmarks");
}
