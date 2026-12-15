"use client";

import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";
import { parseDbDate } from "@/lib/utils/date";
import { MediaDisplay } from "@/components/common";

interface Reply {
  id: number;
  content: string;
  created_at: string;
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  likes_count: number;
  image_url?: string | null;
}

interface ReplyItemProps {
  reply: Reply;
  canDelete?: boolean;
  onDelete?: () => void;
}

export function ReplyItem({ reply, canDelete = false, onDelete }: ReplyItemProps) {
  const router = useRouter();

  return (
    <article className="border-b border-border px-4 py-3 hover:bg-secondary/50 transition-colors">
      <div className="flex gap-3">
        <img
          src={reply.avatar_url || "/default-avatar-v3.png"}
          alt={reply.display_name}
          className="h-10 w-10 rounded-full object-cover cursor-pointer"
          onClick={() => router.push(`/${reply.username}`)}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 flex-wrap min-w-0">
            <span className="font-bold text-foreground hover:underline cursor-pointer truncate">
              {reply.display_name}
            </span>
            <span className="text-muted-foreground truncate">@{reply.username}</span>
            <span className="text-muted-foreground">·</span>
            <span className="text-muted-foreground whitespace-nowrap" suppressHydrationWarning>
              {formatDistanceToNow(parseDbDate(reply.created_at), { locale: ja })}
            </span>
            {canDelete && onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="ml-auto rounded-full p-1 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors"
                aria-label="返信を削除"
                title="返信を削除"
              >
                <Trash2 className="h-[16px] w-[16px]" />
              </button>
            )}
          </div>
          <p className="mt-0.5 text-[15px] text-foreground whitespace-pre-wrap">
            {reply.content}
          </p>
          {reply.image_url && (
            <div className="mt-2">
              <MediaDisplay url={reply.image_url} />
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
