"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Search } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";

export default function AdvancedSearchPage() {
  const router = useRouter();
  const [allWords, setAllWords] = useState("");
  const [exactPhrase, setExactPhrase] = useState("");
  const [anyWords, setAnyWords] = useState("");
  const [noneWords, setNoneWords] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [fromAccount, setFromAccount] = useState("");
  const [toAccount, setToAccount] = useState("");
  const [mentioning, setMentioning] = useState("");
  const [minReplies, setMinReplies] = useState("");
  const [minLikes, setMinLikes] = useState("");
  const [minRetweets, setMinRetweets] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const handleSearch = () => {
    const parts: string[] = [];
    
    if (allWords) parts.push(allWords);
    if (exactPhrase) parts.push(`"${exactPhrase}"`);
    if (anyWords) parts.push(`(${anyWords.split(" ").join(" OR ")})`);
    if (noneWords) parts.push(noneWords.split(" ").map(w => `-${w}`).join(" "));
    if (hashtags) parts.push(hashtags.split(" ").map(h => h.startsWith("#") ? h : `#${h}`).join(" "));
    if (fromAccount) parts.push(`from:${fromAccount.replace("@", "")}`);
    if (toAccount) parts.push(`to:${toAccount.replace("@", "")}`);
    if (mentioning) parts.push(`@${mentioning.replace("@", "")}`);
    if (minReplies) parts.push(`min_replies:${minReplies}`);
    if (minLikes) parts.push(`min_faves:${minLikes}`);
    if (minRetweets) parts.push(`min_retweets:${minRetweets}`);
    if (startDate) parts.push(`since:${startDate}`);
    if (endDate) parts.push(`until:${endDate}`);
    
    const query = parts.join(" ");
    if (query) {
      router.push(`/search?q=${encodeURIComponent(query)}`);
    }
  };

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />

      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px]">
        <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
          <div className="flex items-center gap-4 px-4 py-3">
            <button
              type="button"
              onClick={() => router.back()}
              className="rounded-full p-2 hover:bg-secondary transition-colors"
              aria-label="戻る"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <h1 className="text-xl font-bold">高度な検索</h1>
          </div>
        </div>

        <div className="p-4 space-y-6">
          {/* キーワード */}
          <section className="space-y-4">
            <h2 className="text-lg font-bold border-b border-border pb-2">キーワード</h2>
            
            <div>
              <label className="block text-sm text-muted-foreground mb-1">
                次のキーワードをすべて含む
              </label>
              <input
                type="text"
                value={allWords}
                onChange={(e) => setAllWords(e.target.value)}
                placeholder="例: 猫 犬"
                className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-sm text-muted-foreground mb-1">
                次のフレーズを含む
              </label>
              <input
                type="text"
                value={exactPhrase}
                onChange={(e) => setExactPhrase(e.target.value)}
                placeholder="例: かわいい猫"
                className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-sm text-muted-foreground mb-1">
                次のキーワードのいずれかを含む
              </label>
              <input
                type="text"
                value={anyWords}
                onChange={(e) => setAnyWords(e.target.value)}
                placeholder="例: 猫 犬 うさぎ"
                className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-sm text-muted-foreground mb-1">
                次のキーワードを含まない
              </label>
              <input
                type="text"
                value={noneWords}
                onChange={(e) => setNoneWords(e.target.value)}
                placeholder="例: 広告 PR"
                className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-sm text-muted-foreground mb-1">
                ハッシュタグ
              </label>
              <input
                type="text"
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
                placeholder="例: #猫 #ねこ"
                className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
              />
            </div>
          </section>

          {/* アカウント */}
          <section className="space-y-4">
            <h2 className="text-lg font-bold border-b border-border pb-2">アカウント</h2>
            
            <div>
              <label className="block text-sm text-muted-foreground mb-1">
                次のアカウントから
              </label>
              <input
                type="text"
                value={fromAccount}
                onChange={(e) => setFromAccount(e.target.value)}
                placeholder="例: @username"
                className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-sm text-muted-foreground mb-1">
                次のアカウント宛て
              </label>
              <input
                type="text"
                value={toAccount}
                onChange={(e) => setToAccount(e.target.value)}
                placeholder="例: @username"
                className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-sm text-muted-foreground mb-1">
                次のアカウントへのメンション
              </label>
              <input
                type="text"
                value={mentioning}
                onChange={(e) => setMentioning(e.target.value)}
                placeholder="例: @username"
                className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
              />
            </div>
          </section>

          {/* エンゲージメント */}
          <section className="space-y-4">
            <h2 className="text-lg font-bold border-b border-border pb-2">エンゲージメント</h2>
            
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-sm text-muted-foreground mb-1">
                  最小返信数
                </label>
                <input
                  type="number"
                  value={minReplies}
                  onChange={(e) => setMinReplies(e.target.value)}
                  placeholder="0"
                  min="0"
                  className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-sm text-muted-foreground mb-1">
                  最小いいね数
                </label>
                <input
                  type="number"
                  value={minLikes}
                  onChange={(e) => setMinLikes(e.target.value)}
                  placeholder="0"
                  min="0"
                  className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-sm text-muted-foreground mb-1">
                  最小リポスト数
                </label>
                <input
                  type="number"
                  value={minRetweets}
                  onChange={(e) => setMinRetweets(e.target.value)}
                  placeholder="0"
                  min="0"
                  className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
                />
              </div>
            </div>
          </section>

          {/* 日付 */}
          <section className="space-y-4">
            <h2 className="text-lg font-bold border-b border-border pb-2">日付</h2>
            
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="start-date" className="block text-sm text-muted-foreground mb-1">
                  開始日
                </label>
                <input
                  id="start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
                />
              </div>

              <div>
                <label htmlFor="end-date" className="block text-sm text-muted-foreground mb-1">
                  終了日
                </label>
                <input
                  id="end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
                />
              </div>
            </div>
          </section>

          {/* 検索ボタン */}
          <button
            type="button"
            onClick={handleSearch}
            className="w-full py-3 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-colors flex items-center justify-center gap-2"
          >
            <Search className="h-5 w-5" />
            検索
          </button>
        </div>
      </main>

      <RightSidebar />
    </div>
  );
}
