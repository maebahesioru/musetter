"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Check } from "lucide-react";
import { copyToClipboard } from "@/lib/clipboard";

interface Comment {
  username: string;
  display_name: string;
  avatar_url: string | null;
}

interface CommentHeaderProps {
  comment: Comment;
  showConnector?: boolean;
}

export function CommentHeader({ comment, showConnector = false }: CommentHeaderProps) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);

  // この返信への固定リンクをコピーする（「その他」メニューの実動作）
  const handleCopyLink = async () => {
    const ok = await copyToClipboard(window.location.href);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      alert("リンクをコピーできませんでした");
    }
  };

  return (
    <div className="flex items-start justify-between mb-3">
      <div className="flex gap-3">
        <div className="flex flex-col items-center">
          {showConnector && <div className="w-0.5 h-3 bg-muted-foreground/30 -mt-3" />}
          <img src={comment.avatar_url || "/default-avatar-v3.png"} alt={comment.display_name} className="h-10 w-10 rounded-full object-cover cursor-pointer" onClick={() => router.push(`/${comment.username}`)} />
        </div>
        <div className={showConnector ? "pt-0" : ""}>
          <span className="font-bold text-foreground hover:underline cursor-pointer" onClick={() => router.push(`/${comment.username}`)}>{comment.display_name}</span>
          <p className="text-muted-foreground text-sm">@{comment.username}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={handleCopyLink}
        className="rounded-full p-2 hover:bg-secondary transition-colors text-muted-foreground"
        aria-label={copied ? "リンクをコピーしました" : "返信のリンクをコピー"}
        title={copied ? "リンクをコピーしました" : "返信のリンクをコピー"}
      >
        {copied ? <Check className="h-5 w-5 text-primary" /> : <MoreHorizontal className="h-5 w-5" />}
      </button>
    </div>
  );
}
