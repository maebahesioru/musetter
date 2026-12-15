"use client";

import Link from "next/link";
import { UserPlus } from "lucide-react";

interface List {
  id: number;
  description: string | null;
  cover_image_url: string | null;
  username: string;
  display_name: string;
  avatar_url: string | null;
  member_count: number;
  follower_count: number;
  is_following: boolean;
  is_owner: boolean;
}

interface ListInfoProps {
  list: List;
  onFollow?: () => void;
  onAddMember?: () => void;
  onShowMembers: () => void;
}

export function ListInfo({ list, onFollow, onAddMember, onShowMembers }: ListInfoProps) {
  return (
    <>
      {list.cover_image_url && (
        <div className="h-32 bg-gradient-to-r from-secondary to-muted relative overflow-hidden">
          <img src={list.cover_image_url} alt="リストカバー" className="absolute inset-0 w-full h-full object-cover" />
        </div>
      )}
      <div className="px-4 py-4 border-b border-border">
        {list.description && <p className="text-foreground/80 mb-3">{list.description}</p>}
        <div className="flex items-center gap-4 text-sm">
          <button type="button" onClick={onShowMembers} className="hover:underline">
            <span className="font-bold">{list.member_count}</span><span className="text-muted-foreground"> メンバー</span>
          </button>
          <span className="text-muted-foreground"><span className="font-bold text-foreground">{list.follower_count}</span> フォロワー</span>
        </div>
        <div className="flex items-center gap-2 mt-3">
          <Link href={`/${list.username}`} className="flex items-center gap-2 text-sm text-muted-foreground hover:underline">
            <img src={list.avatar_url || "/default-avatar-v2.png"} alt="" className="h-5 w-5 rounded-full" />
            <span>{list.display_name}</span>
          </Link>
        </div>
        {!list.is_owner && onFollow && (
          <div className="flex gap-2 mt-4">
            <button type="button" className={`flex-1 rounded-full py-2 font-bold ${list.is_following ? "border border-border text-foreground hover:border-red-300 hover:text-red-600" : "bg-foreground text-background hover:bg-foreground/90"}`} onClick={onFollow}>
              {list.is_following ? "フォロー中" : "フォローする"}
            </button>
          </div>
        )}
        {list.is_owner && onAddMember && (
          <div className="flex gap-2 mt-4">
            <button type="button" className="flex items-center gap-2 rounded-full border border-border px-4 py-2 font-bold hover:bg-secondary/50" onClick={onAddMember}>
              <UserPlus className="h-4 w-4" />メンバーを追加
            </button>
          </div>
        )}
      </div>
    </>
  );
}
