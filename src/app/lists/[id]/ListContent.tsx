"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { MobileNav } from "@/components/layout/MobileNav";
import { PostCard } from "@/components/feed/PostCard";
import { ListHeader, ListInfo } from "./components";
import { parseDbDate } from "@/lib/utils/date";
import { copyToClipboard } from "@/lib/clipboard";

interface List { id: number; name: string; description: string | null; is_private: boolean; cover_image_url: string | null; user_id: number; username: string; display_name: string; avatar_url: string | null; member_count: number; follower_count: number; is_following: boolean; is_owner: boolean; }
interface Member { id: number; username: string; display_name: string; avatar_url: string | null; bio: string | null; }
interface Post { id: number; username: string; display_name: string; avatar_url: string | null; content: string; image_url: string | null; image_alt?: string | null; created_at: string; likes_count: number; comments_count: number; views_count: number; retweets_count: number; isLiked?: boolean; isBookmarked?: boolean; isRetweeted?: boolean; }

// Sikotter本家のリスト詳細。人間はROM専用のため編集・削除・メンバー追加・
// フォローの書き込みUIは出さない。
export default function ListDetailPage({ id }: { id: string }) {
  const [list, setList] = useState<List | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"posts" | "members">("posts");
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  useEffect(() => { fetchListData(); }, [id]);

  const fetchListData = async () => {
    const userId = localStorage.getItem("userId");
    try {
      const listRes = await fetch(`/api/lists/${id}${userId ? `?userId=${userId}` : ''}`);
      if (listRes.ok) setList(await listRes.json());
      const membersRes = await fetch(`/api/lists/${id}/members`);
      if (membersRes.ok) {
        const data = await membersRes.json();
        setMembers(data);
        if (data.length > 0) {
          const memberIds = data.map((m: Member) => m.id).join(',');
          const postsUrl = userId ? `/api/lists/${id}/posts?memberIds=${memberIds}&userId=${userId}` : `/api/lists/${id}/posts?memberIds=${memberIds}`;
          const postsRes = await fetch(postsUrl);
          if (postsRes.ok) setPosts(await postsRes.json());
        }
      }
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/lists/${id}`;
    if (navigator.share) { try { await navigator.share({ title: list?.name, url }); } catch { /* ignore */ } }
    else { const ok = await copyToClipboard(url); alert(ok ? "リンクをコピーしました" : "リンクをコピーできませんでした"); }
  };

  if (loading) return <div className="container mx-auto flex min-h-screen max-w-7xl"><Sidebar /><main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] flex items-center justify-center"><div className="text-muted-foreground">読み込み中...</div></main><RightSidebar /><MobileNav /></div>;
  if (!list) return <div className="container mx-auto flex min-h-screen max-w-7xl"><Sidebar /><main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] flex items-center justify-center"><div className="text-muted-foreground">リストが見つかりません</div></main><RightSidebar /><MobileNav /></div>;

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] pb-14 md:pb-0">
        <ListHeader list={list} showMoreMenu={showMoreMenu} setShowMoreMenu={setShowMoreMenu} onShare={handleShare} />
        <ListInfo list={list} onShowMembers={() => setActiveTab("members")} />
        <div className="flex border-b border-border">
          {["posts", "members"].map((tab) => (
            <button key={tab} type="button" onClick={() => setActiveTab(tab as typeof activeTab)} className="flex-1 py-3 text-sm font-medium hover:bg-secondary/50 transition-colors relative">
              <span className={activeTab === tab ? "text-foreground" : "text-muted-foreground"}>{tab === "posts" ? "ポスト" : "メンバー"}</span>
              {activeTab === tab && <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-1 bg-primary rounded-full" />}
            </button>
          ))}
        </div>
        {activeTab === "posts" ? (
          <div>
            {posts.length === 0 ? <div className="p-8 text-center text-muted-foreground">{members.length === 0 ? "メンバーが追加されるとポストが表示されます" : "ポストがありません"}</div>
            : posts.map((post) => <PostCard key={post.id} id={post.id} username={post.display_name} handle={post.username} content={post.content} imageUrl={post.image_url || undefined} imageAlt={post.image_alt || undefined} timestamp={parseDbDate(post.created_at)} likes={post.likes_count} retweets={post.retweets_count || 0} replies={post.comments_count} views={post.views_count} avatarUrl={post.avatar_url || undefined} isLiked={post.isLiked} isBookmarked={post.isBookmarked} isRetweeted={post.isRetweeted} />)}
          </div>
        ) : (
          <div>
            {members.length === 0 ? <div className="p-8 text-center text-muted-foreground">メンバーがいません</div>
            : members.map((member) => (
              <Link key={member.id} href={`/${member.username}`} className="flex items-start gap-3 px-4 py-3 hover:bg-secondary/50 transition-colors">
                <img src={member.avatar_url || "/default-avatar-v3.png"} alt={member.display_name} className="h-10 w-10 rounded-full object-cover" />
                <div className="flex-1 min-w-0">
                  <div><span className="font-bold hover:underline">{member.display_name}</span><p className="text-muted-foreground text-sm">@{member.username}</p></div>
                  {member.bio && <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{member.bio}</p>}
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
      <RightSidebar />
      <MobileNav />
    </div>
  );
}
