"use client";

import { useState } from "react";
import { ArrowLeft, Send, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";

const categories = [
  { id: "bug", label: "バグ報告" },
  { id: "feature", label: "機能リクエスト" },
  { id: "account", label: "アカウントの問題" },
  { id: "abuse", label: "不正利用の報告" },
  { id: "other", label: "その他" },
];

export default function ContactPage() {
  const router = useRouter();
  const [category, setCategory] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, category, subject, message }),
      });
      if (res.ok) {
        setSuccess(true);
      } else {
        const data = await res.json();
        alert(data.error || "送信に失敗しました");
      }
    } catch {
      alert("送信に失敗しました");
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="container mx-auto flex min-h-screen max-w-7xl">
        <Sidebar />
        <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] flex items-center justify-center">
          <div className="text-center p-8">
            <div className="w-16 h-16 rounded-full bg-green-500/10 flex items-center justify-center mx-auto mb-4">
              <Send className="h-8 w-8 text-green-500" />
            </div>
            <h2 className="text-2xl font-bold mb-2">送信完了</h2>
            <p className="text-muted-foreground mb-6">お問い合わせありがとうございます。<br />内容を確認の上、ご連絡いたします。</p>
            <button type="button" onClick={() => router.push("/home")} className="px-6 py-3 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90">ホームに戻る</button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px]">
        <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
          <div className="flex items-center gap-4 px-4 py-3">
            <button type="button" onClick={() => router.back()} className="rounded-full p-2 hover:bg-secondary transition-colors" aria-label="戻る"><ArrowLeft className="h-5 w-5" /></button>
            <h1 className="text-xl font-bold">お問い合わせ</h1>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="p-4 space-y-6">
          <p className="text-sm text-muted-foreground">ご質問やご意見がございましたら、以下のフォームからお問い合わせください。</p>
          <div>
            <label htmlFor="contact-category" className="block text-sm font-medium mb-2">カテゴリ</label>
            <select id="contact-category" value={category} onChange={(e) => setCategory(e.target.value)} required className="w-full rounded-lg border border-border px-4 py-3 bg-background outline-none focus:border-primary">
              <option value="">選択してください</option>
              {categories.map((cat) => (<option key={cat.id} value={cat.id}>{cat.label}</option>))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">メールアドレス</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="返信先のメールアドレス" className="w-full rounded-lg border border-border px-4 py-3 bg-background outline-none focus:border-primary" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">件名</label>
            <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} required placeholder="お問い合わせの件名" className="w-full rounded-lg border border-border px-4 py-3 bg-background outline-none focus:border-primary" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">内容</label>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} required rows={6} placeholder="お問い合わせ内容を詳しくお書きください" className="w-full rounded-lg border border-border px-4 py-3 bg-background outline-none focus:border-primary resize-none" />
          </div>
          <button type="submit" disabled={loading || !category || !email || !subject || !message} className="w-full py-3 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-2">
            {loading ? (<><Loader2 className="h-5 w-5 animate-spin" />送信中...</>) : (<><Send className="h-5 w-5" />送信する</>)}
          </button>
        </form>
      </main>
    </div>
  );
}
