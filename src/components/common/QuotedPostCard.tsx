"use client";

import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";
import { parseDbDate } from "@/lib/utils/date";

interface QuotedPost {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  content: string;
  created_at: string;
}

interface QuotedPostCardProps {
  quotedPost: QuotedPost;
  showTimestamp?: boolean;
}

export function QuotedPostCard({ quotedPost, showTimestamp = true }: QuotedPostCardProps) {
  const router = useRouter();

  return (
    <div
      className="rounded-2xl border border-border p-3 hover:bg-secondary/30 transition-colors cursor-pointer"
      onClick={(e) => {
        e.stopPropagation();
        router.push(`/post/${quotedPost.id}`);
      }}
    >
      <div className="flex items-center gap-2">
        <img
          src={quotedPost.avatar_url || "/default-avatar-v2.png"}
          alt={quotedPost.display_name}
          className="h-5 w-5 rounded-full object-cover"
        />
        <span className="font-bold text-sm text-foreground">{quotedPost.display_name}</span>
        <span className="text-sm text-muted-foreground">@{quotedPost.username}</span>
        {showTimestamp && (
          <>
            <span className="text-sm text-muted-foreground">·</span>
            <span className="text-sm text-muted-foreground" suppressHydrationWarning>
              {formatDistanceToNow(parseDbDate(quotedPost.created_at), { locale: ja })}
            </span>
          </>
        )}
      </div>
      <p className="mt-1 text-sm text-foreground whitespace-pre-wrap line-clamp-3">
        {quotedPost.content}
      </p>
    </div>
  );
}
