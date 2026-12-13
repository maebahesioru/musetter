"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";
import { MobileNav } from "@/components/layout/MobileNav";
import { ConversationList, MessageArea, NewDMModal, NewGroupModal } from "./components";

interface Participant { id: number; username: string; display_name: string; avatar_url: string | null; }
interface Conversation { id: number; updated_at: string; last_message: string | null; last_message_at: string | null; unread_count: number; is_group?: number | boolean; group_name?: string | null; participants: Participant[]; }
interface MessageReaction { emoji: string; count: number; users: { user_id: number; username: string }[]; }
interface Message { id: number; content: string; sender_id: number; is_read: boolean; created_at: string; image_url: string | null; username: string; display_name: string; avatar_url: string | null; reactions?: MessageReaction[]; }
interface SearchUser { id: number; username: string; display_name: string; avatar_url: string | null; }

export default function MessagesPage() {
  const router = useRouter();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [showNewDMModal, setShowNewDMModal] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState("");
  const [userSearchResults, setUserSearchResults] = useState<SearchUser[]>([]);
  const [showNewGroupModal, setShowNewGroupModal] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<SearchUser[]>([]);

  useEffect(() => {
    const userId = localStorage.getItem("userId");
    if (userId) {
      setCurrentUserId(parseInt(userId));
      fetchConversations(userId);
      const interval = setInterval(() => fetchConversations(userId), 10000);
      return () => clearInterval(interval);
    } else { setLoading(false); router.replace("/?modal=login"); }
  }, [router]);

  useEffect(() => {
    if (!selectedConversation) return;
    const interval = setInterval(() => fetchMessages(selectedConversation.id), 5000);
    return () => clearInterval(interval);
  }, [selectedConversation]);

  const fetchConversations = async (userId: string) => {
    try {
      const accessToken = localStorage.getItem("accessToken") || "";
      const headers: Record<string, string> = {};
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      
      const res = await fetch(`/api/messages?userId=${userId}`, { headers });
      if (res.ok) {
        const data = await res.json();
        setConversations(data);
        // 選択中の会話も最新の参加者情報で更新する（新規DM直後の表示名欠落を防ぐ）
        setSelectedConversation(prev => prev ? data.find((c: Conversation) => c.id === prev.id) ?? prev : prev);
      }
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  const handleUserSearch = async (query: string) => {
    setUserSearchQuery(query);
    if (!query.trim()) { setUserSearchResults([]); return; }
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}&type=accounts`);
      if (res.ok) { const data = await res.json(); setUserSearchResults((data.users || []).filter((u: SearchUser) => u.id !== currentUserId)); }
    } catch { /* ignore */ }
  };

  const handleStartConversation = async (targetUserId: number) => {
    if (!currentUserId) return;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1] || "";
      const accessToken = localStorage.getItem("accessToken") || "";
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      
      const res = await fetch("/api/messages", { method: "POST", headers, body: JSON.stringify({ userId: currentUserId, targetUserId }) });
      if (res.ok) {
        const data = await res.json();
        const conversationId = data.id || data.conversationId;
        const target = userSearchResults.find((user) => user.id === targetUserId);
        setShowNewDMModal(false); setUserSearchQuery(""); setUserSearchResults([]);
        fetchConversations(currentUserId.toString());
        setSelectedConversation({
          id: conversationId,
          participants: [{
            id: targetUserId,
            username: target?.username ?? "",
            display_name: target?.display_name || target?.username || "ユーザー",
            avatar_url: target?.avatar_url ?? null,
          }],
        } as Conversation);
        fetchMessages(conversationId);
      } else {
        const errorData = await res.json().catch(() => ({}));
        console.error("Failed to start conversation:", errorData);
      }
    } catch (error) { console.error("Error starting conversation:", error); }
  };

  const fetchMessages = async (conversationId: number) => {
    if (!currentUserId) return;
    try {
      const accessToken = localStorage.getItem("accessToken") || "";
      const headers: Record<string, string> = {};
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      
      const res = await fetch(`/api/messages/${conversationId}?userId=${currentUserId}`, { headers });
      if (res.ok) {
        const data = await res.json();
        // 開いた会話の未読は即座に消す（一覧の未読ドットが残るため）
        setConversations(prev => prev.map(c => c.id === conversationId ? { ...c, unread_count: 0 } : c));
        setMessages(data);
      }
    } catch { /* ignore */ }
  };

  const handleReaction = async (messageId: number, emoji: string) => {
    if (!currentUserId) return;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1] || "";
      const accessToken = localStorage.getItem("accessToken") || "";
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      
      await fetch(`/api/messages/${messageId}/reactions`, { method: "POST", headers, body: JSON.stringify({ userId: currentUserId, emoji }) });
      if (selectedConversation) fetchMessages(selectedConversation.id);
    } catch { /* ignore */ }
  };

  const handleSelectConversation = (conv: Conversation) => { setSelectedConversation(conv); fetchMessages(conv.id); };

  // 右下のメッセージ欄から /messages?c=<id> で来たときに該当スレッドを自動で開く
  useEffect(() => {
    if (loading || selectedConversation) return;
    const conversationId = new URLSearchParams(window.location.search).get("c");
    if (!conversationId) return;
    const target = conversations.find((conversation) => conversation.id === parseInt(conversationId, 10));
    if (target) handleSelectConversation(target);
    // handleSelectConversation は毎レンダー作り直されるため依存に含めない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, conversations, selectedConversation]);

  const handleSendMessage = async (content: string, imageUrl: string | null): Promise<boolean> => {
    if (!selectedConversation || !currentUserId) return false;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1] || "";
      const accessToken = localStorage.getItem("accessToken") || "";
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      
      const res = await fetch(`/api/messages/${selectedConversation.id}`, { method: "POST", headers, body: JSON.stringify({ userId: currentUserId, content, imageUrl }) });
      if (res.ok) {
        fetchMessages(selectedConversation.id);
        fetchConversations(currentUserId.toString());
        return true;
      }
      const d = await res.json().catch(() => ({}));
      alert(d.error || "メッセージの送信に失敗しました");
      return false;
    } catch (error) {
      console.error("Failed to send message:", error);
      alert("メッセージの送信に失敗しました");
      return false;
    }
  };

  const handleDeleteMessage = async (messageId: number) => {
    if (!selectedConversation || !currentUserId) return;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1] || "";
      const accessToken = localStorage.getItem("accessToken") || "";
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      
      const res = await fetch(`/api/messages/${selectedConversation.id}`, { method: "DELETE", headers, body: JSON.stringify({ userId: currentUserId, messageId }) });
      if (res.ok) setMessages((prev) => prev.filter((m) => m.id !== messageId));
      else { const d = await res.json().catch(() => ({})); alert(d.error || "メッセージの削除に失敗しました"); }
    } catch (error) { console.error("Failed to delete message:", error); alert("メッセージの削除に失敗しました"); }
  };

  const handleLeaveGroup = async () => {
    if (!selectedConversation || !currentUserId) return;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1] || "";
      const accessToken = localStorage.getItem("accessToken") || "";
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;

      const res = await fetch(`/api/messages/${selectedConversation.id}/leave`, { method: "POST", headers, body: JSON.stringify({ userId: currentUserId }) });
      if (res.ok) { setSelectedConversation(null); fetchConversations(currentUserId.toString()); }
      else { const d = await res.json().catch(() => ({})); alert(d.error || "グループの退出に失敗しました"); }
    } catch (error) { console.error("Failed to leave group:", error); alert("グループの退出に失敗しました"); }
  };

  const handleCreateGroup = async () => {
    if (!currentUserId || selectedGroupMembers.length < 1) return;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1] || "";
      const accessToken = localStorage.getItem("accessToken") || "";
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      
      const res = await fetch("/api/messages", { method: "POST", headers, body: JSON.stringify({ userId: currentUserId, isGroup: true, groupName: groupName || `グループ(${selectedGroupMembers.length + 1}人)`, memberIds: selectedGroupMembers.map((m) => m.id) }) });
      if (res.ok) { setShowNewGroupModal(false); setGroupName(""); setSelectedGroupMembers([]); fetchConversations(currentUserId.toString()); }
      else { const d = await res.json().catch(() => ({})); alert(d.error || "グループの作成に失敗しました"); }
    } catch (error) { console.error("Failed to create group:", error); alert("グループの作成に失敗しました"); }
  };

  if (!currentUserId && !loading) {
    return (
      <div className="container mx-auto flex min-h-screen max-w-7xl">
        <Sidebar />
        <main className="flex-1 min-w-0 border-x border-border min-h-screen flex items-center justify-center">
          <div className="text-center"><p className="text-muted-foreground mb-4">ログインしてください</p><Link href="/i/flow/login" className="text-primary hover:underline">ログイン</Link></div>
        </main>
      </div>
    );
  }

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <div className={`w-full md:w-[400px] border-x border-border min-h-screen flex flex-col ${selectedConversation ? "hidden md:flex" : "flex"}`}>
        <ConversationList conversations={conversations} selectedId={selectedConversation?.id || null} searchQuery={searchQuery} setSearchQuery={setSearchQuery} loading={loading} onSelect={handleSelectConversation} onNewDM={() => setShowNewDMModal(true)} onNewGroup={() => setShowNewGroupModal(true)} />
      </div>
      <div className={`flex-1 min-w-0 border-r border-border min-h-screen flex-col ${selectedConversation ? "flex" : "hidden md:flex"}`}>
        <MessageArea conversation={selectedConversation} messages={messages} currentUserId={currentUserId} onBack={() => setSelectedConversation(null)} onSend={handleSendMessage} onReaction={handleReaction} onDelete={handleDeleteMessage} onLeave={handleLeaveGroup} />
      </div>
      {showNewDMModal && <NewDMModal query={userSearchQuery} setQuery={setUserSearchQuery} results={userSearchResults} onSearch={handleUserSearch} onSelect={handleStartConversation} onClose={() => { setShowNewDMModal(false); setUserSearchQuery(""); setUserSearchResults([]); }} />}
      {showNewGroupModal && <NewGroupModal groupName={groupName} setGroupName={setGroupName} selectedMembers={selectedGroupMembers} setSelectedMembers={setSelectedGroupMembers} searchQuery={userSearchQuery} setSearchQuery={setUserSearchQuery} searchResults={userSearchResults} onSearch={handleUserSearch} onCreate={handleCreateGroup} onClose={() => { setShowNewGroupModal(false); setGroupName(""); setSelectedGroupMembers([]); setUserSearchQuery(""); setUserSearchResults([]); }} />}
      <MobileNav />
    </div>
  );
}
