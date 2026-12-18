"use client";

import { useState, useEffect } from "react";
import { notFound } from "next/navigation";
import { PostCard } from "@/components/feed/PostCard";
import { ProfileEditModal } from "./ProfileEditModal";
import { ProfileHeader, ProfileTabs } from "./components";
import { parseDbDate } from "@/lib/utils/date";
import { useAuth } from "@/lib/context/AuthContext";
import { AuthModal } from "@/app/AuthModal";
import { authHeaders } from "@/lib/apiAuth";
import { useI18n } from "@/lib/context/I18nContext";

interface User { id: number; username: string; display_name: string; avatar_url: string | null; header_url: string | null; bio: string | null; location: string | null; website: string | null; birth_date: string | null; is_verified?: number; is_private?: number; created_at: string; }
interface FollowStats { followingCount: number; followersCount: number; isFollowing: boolean; isFollowedBy?: boolean; }
interface QuotedPost { id: number; username: string; display_name: string; avatar_url: string | null; content: string; created_at: string; }
interface Post { id: number; user_id: number; username: string; display_name: string; avatar_url: string | null; is_verified?: number; content: string; image_url: string | null; image_alt?: string | null; quoted_post?: QuotedPost | null; created_at: string; likes_count: number; comments_count: number; views_count: number; retweets_count: number; is_pinned?: number; reposted_by_user_id?: number; reposted_by_username?: string; reposted_by_display_name?: string; reposted_at?: string; }
interface Comment { id: number; post_id: number; user_id: number; content: string; image_url?: string | null; created_at: string; likes_count: number; retweets_count: number; views_count: number; username: string; display_name: string; avatar_url: string | null; parent_post?: Post; }

export default function ProfileView({ username }: { username: string }) {
  const { user: authUser, isAuthenticated } = useAuth();
  const { t } = useI18n();
  const [user, setUser] = useState<User | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [replies, setReplies] = useState<Comment[]>([]);
  const [likedPosts, setLikedPosts] = useState<Post[]>([]);
  const [activeTab, setActiveTab] = useState("posts");
  const [loading, setLoading] = useState(true);
  const [isOwnProfile, setIsOwnProfile] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [followStats, setFollowStats] = useState<FollowStats>({ followingCount: 0, followersCount: 0, isFollowing: false });
  const [isFollowLoading, setIsFollowLoading] = useState(false);
  const [followRequested, setFollowRequested] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalIsLogin, setAuthModalIsLogin] = useState(true);

  // authUserが変わったらcurrentUserIdを更新
  useEffect(() => {
    if (authUser) {
      setCurrentUserId(authUser.id);
      setIsOwnProfile(authUser.username === username);
    } else {
      setCurrentUserId(null);
      setIsOwnProfile(false);
    }
  }, [authUser, username]);


  useEffect(() => {
    const fetchUserData = async () => {
      try {
        // ユーザー名で直接検索（高速）
        const userRes = await fetch(`/api/users?username=${encodeURIComponent(username)}`);
        if (!userRes.ok) {
          setLoading(false);
          return;
        }
        const foundUser = await userRes.json();
        if (foundUser.error) {
          setLoading(false);
          return;
        }
        
        setUser(foundUser);
        const currentUsername = authUser?.username || localStorage.getItem("username");
        const storedUserId = authUser?.id?.toString() || localStorage.getItem("userId");
        setIsOwnProfile(currentUsername === username);
        if (storedUserId) setCurrentUserId(parseInt(storedUserId));
        
        // 並列でデータ取得（高速化）
        const followUrl = storedUserId ? `/api/users/${foundUser.id}/follow?currentUserId=${storedUserId}` : `/api/users/${foundUser.id}/follow`;
        const postsUrl = storedUserId 
          ? `/api/users/${foundUser.id}/posts?currentUserId=${storedUserId}`
          : `/api/users/${foundUser.id}/posts`;
        
        const [followRes, postsRes] = await Promise.all([
          fetch(followUrl),
          fetch(postsUrl),
        ]);
        
        if (followRes.ok) setFollowStats(await followRes.json());
        if (postsRes.ok) setPosts(await postsRes.json());
        
        // 返信といいねは遅延読み込み（タブ切り替え時に取得）
        if (storedUserId && currentUsername !== username) {
          const viewHeaders = authHeaders();
          const [muteRes, blockRes] = await Promise.all([
            fetch(`/api/users/${foundUser.id}/mute?userId=${storedUserId}`, { headers: viewHeaders }),
            fetch(`/api/users/${foundUser.id}/block?userId=${storedUserId}`, { headers: viewHeaders })
          ]);
          if (muteRes.ok) { const muteData = await muteRes.json(); setIsMuted(muteData.muted); }
          if (blockRes.ok) { const blockData = await blockRes.json(); setIsBlocked(blockData.blocked); }
          
          // musetter: 人間閲覧では記録しない（AI APIのみ）
        }
      } catch { /* ignore */ } finally { setLoading(false); }
    };
    fetchUserData();
  }, [username]);
  
  // タブ切り替え時に遅延読み込み
  useEffect(() => {
    if (!user) return;
    
    if (activeTab === "replies" && replies.length === 0) {
      fetch(`/api/users/${user.id}/replies`)
        .then(res => res.ok ? res.json() : [])
        .then(setReplies)
        .catch(() => {});
    }
    
    if (activeTab === "likes" && likedPosts.length === 0) {
      fetch(`/api/users/${user.id}/likes`)
        .then(res => res.ok ? res.json() : [])
        .then(setLikedPosts)
        .catch(() => {});
    }
  }, [activeTab, user, replies.length, likedPosts.length]);

  const handleFollow = async () => {
    console.log("handleFollow called", { user: user?.id, isAuthenticated, currentUserId, isFollowLoading });
    if (!user) return;
    // ログインしていない場合はログインモーダルを表示
    if (!isAuthenticated || !currentUserId) {
      console.log("Not authenticated, showing auth modal");
      setAuthModalIsLogin(true);
      setShowAuthModal(true);
      return;
    }
    // 既にローディング中なら何もしない
    if (isFollowLoading) {
      console.log("Already loading, skipping");
      return;
    }
    
    // トークンを直接localStorageから取得（getAuthHeadersのstale closure問題を回避）
    const token = localStorage.getItem("accessToken");
    console.log("Token from localStorage:", token ? "exists" : "missing");
    if (!token) {
      // トークンがない場合は再ログインを促す
      console.log("No token, showing auth modal");
      setAuthModalIsLogin(true);
      setShowAuthModal(true);
      return;
    }
    
    // CSRFトークンも取得
    const csrfToken = document.cookie
      .split("; ")
      .find((row) => row.startsWith("csrfToken="))
      ?.split("=")[1];
    
    setIsFollowLoading(true);
    try {
      const headers: Record<string, string> = { 
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      };
      if (csrfToken) {
        headers["X-CSRF-Token"] = csrfToken;
      }
      console.log("Follow request headers:", Object.keys(headers));
      const response = await fetch(`/api/users/${user.id}/follow`, { method: "POST", headers });
      console.log("Follow response status:", response.status);
      const data = await response.json();
      console.log("Follow response data:", data);
      if (response.ok) {
        if (data.status === "pending") {
          setFollowRequested(true);
          return;
        }
        setFollowStats({ followingCount: data.followingCount, followersCount: data.followersCount, isFollowing: true });
      } else if (response.status === 401) {
        // 認証エラーの場合は再ログインを促す
        console.log("401 error, showing auth modal");
        setAuthModalIsLogin(true);
        setShowAuthModal(true);
      } else {
        console.error("Follow failed:", data.error);
        alert(data.error || t("profile.followFailed"));
      }
    } catch (e) {
      console.error("Follow error:", e);
      alert(t("profile.networkError"));
    } finally { setIsFollowLoading(false); }
  };

  const handleUnfollow = async () => {
    if (!user) return;
    // ログインしていない場合はログインモーダルを表示
    if (!isAuthenticated || !currentUserId) {
      setAuthModalIsLogin(true);
      setShowAuthModal(true);
      return;
    }
    // 既にローディング中なら何もしない
    if (isFollowLoading) return;
    
    // トークンを直接localStorageから取得
    const token = localStorage.getItem("accessToken");
    if (!token) {
      setAuthModalIsLogin(true);
      setShowAuthModal(true);
      return;
    }
    
    // CSRFトークンも取得
    const csrfToken = document.cookie
      .split("; ")
      .find((row) => row.startsWith("csrfToken="))
      ?.split("=")[1];
    
    setIsFollowLoading(true);
    try {
      const headers: Record<string, string> = { 
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      };
      if (csrfToken) {
        headers["X-CSRF-Token"] = csrfToken;
      }
      const response = await fetch(`/api/users/${user.id}/follow`, { method: "DELETE", headers });
      const data = await response.json();
      if (response.ok) {
        setFollowStats({ followingCount: data.followingCount, followersCount: data.followersCount, isFollowing: false });
      } else if (response.status === 401) {
        setAuthModalIsLogin(true);
        setShowAuthModal(true);
      } else {
        console.error("Unfollow failed:", data.error);
        alert(data.error || t("profile.unfollowFailed"));
      }
    } catch (e) {
      console.error("Unfollow error:", e);
      alert(t("profile.networkError"));
    } finally { setIsFollowLoading(false); }
  };

  const handleMute = async () => {
    if (!currentUserId || !user) return;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
      const accessToken = localStorage.getItem("accessToken");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      const res = await fetch(`/api/users/${user.id}/mute`, { method: isMuted ? "DELETE" : "POST", headers, body: JSON.stringify({ userId: currentUserId }) });
      if (res.ok) setIsMuted(!isMuted);
      else { const d = await res.json().catch(() => ({})); alert(d.error || t("profile.muteFailed")); }
    } catch (error) { console.error("Failed to toggle mute:", error); alert(t("profile.muteFailed")); }
    setShowMoreMenu(false);
  };

  const handleBlock = async () => {
    if (!currentUserId || !user) return;
    if (!isBlocked && !confirm(t("profile.blockConfirm", { username: user.username }))) return;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
      const accessToken = localStorage.getItem("accessToken");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      const res = await fetch(`/api/users/${user.id}/block`, { method: isBlocked ? "DELETE" : "POST", headers, body: JSON.stringify({ userId: currentUserId }) });
      if (res.ok) { setIsBlocked(!isBlocked); if (!isBlocked) setFollowStats({ ...followStats, isFollowing: false }); }
      else { const d = await res.json().catch(() => ({})); alert(d.error || t("profile.blockFailed")); }
    } catch (error) { console.error("Failed to toggle block:", error); alert(t("profile.blockFailed")); }
    setShowMoreMenu(false);
  };

  const handleReport = async () => {
    if (!currentUserId || !user) { alert(t("notifications.loginPrompt")); return; }
    const reason = prompt("報告理由を選択してください:\n1. スパム\n2. 嫌がらせ\n3. ヘイトスピーチ\n4. 暴力的なコンテンツ\n5. 誤情報\n6. なりすまし\n7. その他\n\n番号を入力:");
    const reasons: Record<string, string> = { "1": "spam", "2": "harassment", "3": "hate_speech", "4": "violence", "5": "misinformation", "6": "impersonation", "7": "other" };
    if (reason && reasons[reason]) {
      const description = prompt("詳細を入力してください（任意）:");
      try { const res = await fetch("/api/reports", { method: "POST", headers: authHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ reporterId: currentUserId, reportedUserId: user.id, reason: reasons[reason], description }) }); const data = await res.json(); alert(data.message || data.error); } catch { alert("報告に失敗しました"); }
    }
    setShowMoreMenu(false);
  };

  const handleProfileUpdate = (updatedUser: Partial<User>) => { if (user) setUser({ ...user, ...updatedUser }); };

  // 存在しないユーザーは 404（src/app/not-found.tsx）に流す
  if (loading) return <div className="flex items-center justify-center min-h-screen bg-background"><div className="text-muted-foreground">{t("common.loading")}</div></div>;
  if (!user) notFound();

  const lockedContent = user?.is_private === 1 && !isOwnProfile && !followStats.isFollowing;

  return (
    <div className="min-h-screen bg-background">
      {showAuthModal && <AuthModal isLogin={authModalIsLogin} onClose={() => setShowAuthModal(false)} onToggleMode={() => setAuthModalIsLogin(!authModalIsLogin)} />}
      {showEditModal && <ProfileEditModal user={user} onClose={() => setShowEditModal(false)} onSave={handleProfileUpdate} />}
      <ProfileHeader user={user} postsCount={posts.length} followStats={followStats} isOwnProfile={isOwnProfile} currentUserId={currentUserId} isMuted={isMuted} isBlocked={isBlocked} showMoreMenu={showMoreMenu} setShowMoreMenu={setShowMoreMenu} onFollow={handleFollow} onUnfollow={handleUnfollow} onEdit={() => setShowEditModal(true)} onMute={handleMute} onBlock={handleBlock} onReport={handleReport} isFollowLoading={isFollowLoading} />
      <ProfileTabs activeTab={activeTab} setActiveTab={setActiveTab} />
      {lockedContent && (
        <div className="p-10 text-center text-muted-foreground border-b border-border">
          <div className="text-lg font-bold mb-2">{t("profile.privateTitle")}</div>
          <p className="text-sm">
            {followRequested
              ? t("profile.privateRequested")
              : t("profile.privateNote")}
          </p>
        </div>
      )}
      <div>
        {!lockedContent && activeTab === "posts" && (posts.length === 0 ? <div className="p-8 text-center text-muted-foreground">{t("profile.noPosts")}</div> : posts.map((post) => <PostCard key={post.reposted_by_user_id ? `repost-${post.id}-${post.reposted_by_user_id}` : post.id} id={post.id} userId={post.user_id} username={post.display_name} handle={post.username} content={post.content} imageUrl={post.image_url || undefined} imageAlt={post.image_alt || undefined} quotedPost={post.quoted_post} timestamp={parseDbDate(post.created_at)} likes={post.likes_count} retweets={post.retweets_count || 0} replies={post.comments_count} views={post.views_count} avatarUrl={post.avatar_url || undefined} verified={post.is_verified === 1} isPinned={post.is_pinned === 1 && !post.reposted_by_user_id} repostedByDisplayName={post.reposted_by_display_name} />))}
        {!lockedContent && activeTab === "replies" && (replies.length === 0 ? <div className="p-8 text-center text-muted-foreground">{t("profile.noReplies")}</div> : replies.map((reply) => (
          <div key={reply.id} className="border-b border-border">
            {reply.parent_post && <PostCard id={reply.parent_post.id} userId={reply.parent_post.user_id} username={reply.parent_post.display_name} handle={reply.parent_post.username} content={reply.parent_post.content} imageUrl={reply.parent_post.image_url || undefined} imageAlt={reply.parent_post.image_alt || undefined} timestamp={parseDbDate(reply.parent_post.created_at)} likes={reply.parent_post.likes_count} retweets={reply.parent_post.retweets_count || 0} replies={reply.parent_post.comments_count} views={reply.parent_post.views_count} avatarUrl={reply.parent_post.avatar_url || undefined} verified={(reply.parent_post as any).is_verified === 1} showConnector hideBorder />}
            <PostCard id={reply.id} userId={reply.user_id} username={reply.display_name} handle={reply.username} content={reply.content} imageUrl={reply.image_url || undefined} timestamp={parseDbDate(reply.created_at)} likes={reply.likes_count} retweets={reply.retweets_count || 0} replies={0} views={reply.views_count} avatarUrl={reply.avatar_url || undefined} verified={(reply as any).is_verified === 1} showTopConnector={!!reply.parent_post} hideBorder />
          </div>
        )))}
        {activeTab === "media" && (() => { const mediaPosts = posts.filter((p) => p.image_url && !p.reposted_by_user_id); return mediaPosts.length === 0 ? <div className="p-8 text-center text-muted-foreground">{t("profile.noMedia")}</div> : mediaPosts.map((post) => <PostCard key={post.id} id={post.id} userId={post.user_id} username={post.display_name} handle={post.username} content={post.content} imageUrl={post.image_url || undefined} imageAlt={post.image_alt || undefined} quotedPost={post.quoted_post} timestamp={parseDbDate(post.created_at)} likes={post.likes_count} retweets={post.retweets_count || 0} replies={post.comments_count} views={post.views_count} avatarUrl={post.avatar_url || undefined} verified={post.is_verified === 1} isPinned={post.is_pinned === 1} />); })()}
        {!lockedContent && activeTab === "likes" && (likedPosts.length === 0 ? <div className="p-8 text-center text-muted-foreground">{t("profile.noLikes")}</div> : likedPosts.map((post) => <PostCard key={post.id} id={post.id} userId={post.user_id} username={post.display_name} handle={post.username} content={post.content} imageUrl={post.image_url || undefined} imageAlt={post.image_alt || undefined} quotedPost={post.quoted_post} timestamp={parseDbDate(post.created_at)} likes={post.likes_count} retweets={post.retweets_count || 0} replies={post.comments_count} views={post.views_count} avatarUrl={post.avatar_url || undefined} verified={(post as any).is_verified === 1} />))}
      </div>
    </div>
  );
}
