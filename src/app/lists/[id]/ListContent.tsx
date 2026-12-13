"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { PostCard } from "@/components/feed/PostCard";
import { ListHeader, ListInfo, EditListModal, AddMemberModal } from "./components";
import { parseDbDate } from "@/lib/utils/date";
import { authHeaders } from "@/lib/apiAuth";
import { copyToClipboard } from "@/lib/clipboard";

interface List { id: number; name: string; description: string | null; is_private: boolean; cover_image_url: string | null; user_id: number; username: string; display_name: string; avatar_url: string | null; member_count: number; follower_count: number; is_following: boolean; is_owner: boolean; }
interface Member { id: number; username: string; display_name: string; avatar_url: string | null; bio: string | null; }
interface Post { id: number; username: string; display_name: string; avatar_url: string | null; content: string; image_url: string | null; image_alt?: string | null; created_at: string; likes_count: number; comments_count: number; views_count: number; retweets_count: number; isLiked?: boolean; isBookmarked?: boolean; isRetweeted?: boolean; }

export default function ListDetailPage({ id }: { id: string }) {
  const router = useRouter();
  const [list, setList] = useState<List | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"posts" | "members">("posts");
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Member[]>([]);

  useEffect(() => { fetchListData(); }, [id]);

  const fetchListData = async () => {
    const userId = localStorage.getItem("userId");
    try {
      // 非公開リストはトークンで所有者を判定するため Authorization を必ず付ける
      const authOpts = { headers: authHeaders() };
      const listRes = await fetch(`/api/lists/${id}${userId ? `?userId=${userId}` : ''}`, authOpts);
      if (listRes.ok) setList(await listRes.json());
      const membersRes = await fetch(`/api/lists/${id}/members`, authOpts);
      if (membersRes.ok) {
        const data = await membersRes.json();
        setMembers(data);
        if (data.length > 0) {
          const memberIds = data.map((m: Member) => m.id).join(',');
          const postsUrl = userId ? `/api/lists/${id}/posts?memberIds=${memberIds}&userId=${userId}` : `/api/lists/${id}/posts?memberIds=${memberIds}`;
          const postsRes = await fetch(postsUrl, authOpts);
          if (postsRes.ok) setPosts(await postsRes.json());
        }
      }
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  const handleSearchUsers = async (query: string) => {
    if (!query.trim()) { setSearchResults([]); return; }
    try { const res = await fetch(`/api/search?q=${encodeURIComponent(query)}&type=accounts`); if (res.ok) { const data = await res.json(); setSearchResults(data.users || []); } } catch { /* ignore */ }
  };

  const handleAddMember = async (memberId: number) => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try { const res = await fetch(`/api/lists/${id}/members`, { method: "POST", headers: authHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ userId: parseInt(userId), memberId }) }); if (res.ok) fetchListData(); } catch { /* ignore */ }
  };

  const handleRemoveMember = async (memberId: number) => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try { const res = await fetch(`/api/lists/${id}/members`, { method: "DELETE", headers: authHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ userId: parseInt(userId), memberId }) }); if (res.ok) { setMembers((prev) => prev.filter((m) => m.id !== memberId)); if (list) setList({ ...list, member_count: list.member_count - 1 }); } } catch { /* ignore */ }
  };

  const handleFollow = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId || !list) return;
    try { const res = await fetch(`/api/lists/${id}/follow`, { method: list.is_following ? "DELETE" : "POST", headers: authHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ userId: parseInt(userId) }) }); if (res.ok) setList({ ...list, is_following: !list.is_following, follower_count: list.is_following ? list.follower_count - 1 : list.follower_count + 1 }); } catch { /* ignore */ }
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/lists/${id}`;
    if (navigator.share) { try { await navigator.share({ title: list?.name, url }); } catch { /* ignore */ } }
    else { const ok = await copyToClipboard(url); alert(ok ? "リンクをコピーしました" : "リンクをコピーできませんでした"); }
  };

  const handleDelete = async () => {
    if (!confirm("このリストを削除しますか？")) return;
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try { const res = await fetch(`/api/lists/${id}`, { method: "DELETE", headers: authHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ userId: parseInt(userId) }) }); if (res.ok) router.push("/lists"); } catch { alert("削除に失敗しました"); }
    setShowMoreMenu(false);
  };

  const handleSaveEdit = async (name: string, description: string, isPrivate: boolean, coverImage: File | null) => {
    const userId = localStorage.getItem("userId");
    if (!userId || !name.trim() || !list) return;
    try {
      let coverImageUrl = list.cover_image_url;
      if (coverImage) {
        const formData = new FormData(); formData.append("file", coverImage); formData.append("type", "list");
        const uploadRes = await fetch("/api/upload", { method: "POST", headers: authHeaders(), body: formData });
        if (uploadRes.ok) { const uploadData = await uploadRes.json(); coverImageUrl = uploadData.url; }
      }
      const res = await fetch(`/api/lists/${id}`, { method: "PATCH", headers: authHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ userId: parseInt(userId), name: name.trim(), description: description.trim() || null, isPrivate, coverImageUrl }) });
      if (res.ok) { setList({ ...list, name: name.trim(), description: description.trim() || null, is_private: isPrivate, cover_image_url: coverImageUrl }); setShowEditModal(false); } else { alert("リストの更新に失敗しました"); }
    } catch { alert("更新に失敗しました"); }
  };

  if (loading) return <div className="container mx-auto flex min-h-screen max-w-7xl"><Sidebar /><main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] flex items-center justify-center"><div className="text-muted-foreground">読み込み中...</div></main><RightSidebar /></div>;
  if (!list) return <div className="container mx-auto flex min-h-screen max-w-7xl"><Sidebar /><main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] flex items-center justify-center"><div className="text-muted-foreground">リストが見つかりません</div></main><RightSidebar /></div>;

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px]">
        <ListHeader list={list} showMoreMenu={showMoreMenu} setShowMoreMenu={setShowMoreMenu} onEdit={() => { setShowEditModal(true); setShowMoreMenu(false); }} onDelete={handleDelete} onShare={handleShare} />
        <ListInfo list={list} onFollow={handleFollow} onAddMember={() => setShowAddMemberModal(true)} onShowMembers={() => setActiveTab("members")} />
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
            {posts.length === 0 ? <div className="p-8 text-center text-muted-foreground">{members.length === 0 ? "メンバーを追加するとポストが表示されます" : "ポストがありません"}</div>
            : posts.map((post) => <PostCard key={post.id} id={post.id} username={post.display_name} handle={post.username} content={post.content} imageUrl={post.image_url || undefined} imageAlt={post.image_alt || undefined} timestamp={parseDbDate(post.created_at)} likes={post.likes_count} retweets={post.retweets_count || 0} replies={post.comments_count} views={post.views_count} avatarUrl={post.avatar_url || undefined} isLiked={post.isLiked} isBookmarked={post.isBookmarked} isRetweeted={post.isRetweeted} />)}
          </div>
        ) : (
          <div>
            {members.length === 0 ? <div className="p-8 text-center text-muted-foreground">メンバーがいません</div>
            : members.map((member) => (
              <Link key={member.id} href={`/${member.username}`} className="flex items-start gap-3 px-4 py-3 hover:bg-secondary/50 transition-colors">
                <img src={member.avatar_url || "/default-avatar.png"} alt={member.display_name} className="h-10 w-10 rounded-full object-cover" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <div><span className="font-bold hover:underline">{member.display_name}</span><p className="text-muted-foreground text-sm">@{member.username}</p></div>
                    {list.is_owner && <button type="button" className="rounded-full border border-border px-3 py-1 text-sm hover:bg-secondary/50" onClick={(e) => { e.preventDefault(); handleRemoveMember(member.id); }}>削除</button>}
                  </div>
                  {member.bio && <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{member.bio}</p>}
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
      <RightSidebar />
      {showEditModal && <EditListModal name={list.name} description={list.description || ""} isPrivate={list.is_private} coverPreview={list.cover_image_url} onSave={handleSaveEdit} onClose={() => setShowEditModal(false)} />}
      {showAddMemberModal && <AddMemberModal searchQuery={searchQuery} setSearchQuery={setSearchQuery} searchResults={searchResults} members={members} onSearch={handleSearchUsers} onAdd={handleAddMember} onRemove={handleRemoveMember} onClose={() => { setShowAddMemberModal(false); setSearchQuery(""); setSearchResults([]); }} />}
    </div>
  );
}
