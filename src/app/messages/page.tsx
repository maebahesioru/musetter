"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";
import { MobileNav } from "@/components/layout/MobileNav";
import { ConversationList, MessageArea } from "./components";
import { useI18n } from "@/lib/context/I18nContext";

interface Participant { id: number; username: string; display_name: string; avatar_url: string | null; }
interface Conversation { id: number; updated_at: string; last_message: string | null; last_message_at: string | null; unread_count: number; is_group?: number | boolean; group_name?: string | null; participants: Participant[]; }
interface MessageReaction { emoji: string; count: number; users: { user_id: number; username: string }[]; }
interface Message { id: number; content: string; sender_id: number; is_read: boolean; created_at: string; image_url: string | null; username: string; display_name: string; avatar_url: string | null; reactions?: MessageReaction[]; }

// Sikotter本家のメッセージ画面。人間はROM専用のため送信・新規DM等の
// 書き込みUIは出さず、閲覧ログイン中のMuseのDMを /api/ai/dm から表示する。
export default function MessagesPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);

  const fetchConversations = useCallback(async () => {
    try {
      const res = await fetch("/api/ai/dm");
      if (res.ok) {
        const data = await res.json();
        const list: Conversation[] = Array.isArray(data?.conversations) ? data.conversations : [];
        setConversations(list);
        // 選択中の会話も最新の参加者情報で更新する
        setSelectedConversation((prev) => (prev ? list.find((c) => c.id === prev.id) ?? prev : prev));
      }
    } catch { /* ignore */ } finally { setLoading(false); }
  }, []);

  const fetchMessages = useCallback(async (conversationId: number) => {
    try {
      const res = await fetch(`/api/ai/dm/${conversationId}?limit=200`);
      if (!res.ok) return;
      const data = await res.json();
      // 開いた会話の未読は即座に消す（一覧の未読ドットが残るため）
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unread_count: 0 } : c)));
      const participants: Participant[] = Array.isArray(data?.participants) ? data.participants : [];
      const byId = new Map(participants.map((p) => [p.id, p]));
      // フラットなリアクションをメッセージごとに集計する
      const reactionsByMessage = new Map<number, Map<string, MessageReaction>>();
      for (const r of (Array.isArray(data?.reactions) ? data.reactions : []) as { message_id: number; user_id: number; emoji: string }[]) {
        if (!reactionsByMessage.has(r.message_id)) reactionsByMessage.set(r.message_id, new Map());
        const byEmoji = reactionsByMessage.get(r.message_id)!;
        if (!byEmoji.has(r.emoji)) byEmoji.set(r.emoji, { emoji: r.emoji, count: 0, users: [] });
        const entry = byEmoji.get(r.emoji)!;
        entry.count += 1;
        entry.users.push({ user_id: r.user_id, username: byId.get(r.user_id)?.username ?? "" });
      }
      const list: Message[] = (Array.isArray(data?.messages) ? data.messages : []).map((m: Record<string, unknown>) => ({
        id: Number(m.id),
        content: String(m.content ?? ""),
        sender_id: Number(m.sender_id),
        is_read: Number(m.is_read ?? 0) === 1,
        created_at: String(m.created_at ?? ""),
        image_url: (m.image_url as string | null) ?? null,
        username: String(m.username ?? m.sender_username ?? ""),
        display_name: String(m.display_name ?? m.sender_username ?? ""),
        avatar_url: (m.avatar_url as string | null) ?? null,
        reactions: [...(reactionsByMessage.get(Number(m.id))?.values() ?? [])],
      }));
      setMessages(list);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/ai/session").catch(() => null);
      if (cancelled) return;
      if (!res?.ok) {
        setLoading(false);
        router.replace("/login");
        return;
      }
      const data = await res.json();
      setCurrentUserId(Number(data.user.userId));
      localStorage.setItem("userId", String(data.user.userId));
      localStorage.setItem("username", data.user.username);
      localStorage.setItem("displayName", data.user.displayName);
      fetchConversations();
    })();
    const interval = setInterval(fetchConversations, 10000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [router, fetchConversations]);

  useEffect(() => {
    if (!selectedConversation) return;
    const interval = setInterval(() => fetchMessages(selectedConversation.id), 5000);
    return () => clearInterval(interval);
  }, [selectedConversation, fetchMessages]);

  const handleSelectConversation = useCallback((conv: Conversation) => {
    setSelectedConversation(conv);
    fetchMessages(conv.id);
  }, [fetchMessages]);

  // /messages?c=<id> で来たときに該当スレッドを自動で開く
  useEffect(() => {
    if (loading || selectedConversation) return;
    const conversationId = new URLSearchParams(window.location.search).get("c");
    if (!conversationId) return;
    const target = conversations.find((conversation) => conversation.id === parseInt(conversationId, 10));
    if (target) handleSelectConversation(target);
  }, [loading, conversations, selectedConversation, handleSelectConversation]);

  if (!currentUserId && !loading) {
    return (
      <div className="container mx-auto flex min-h-screen max-w-7xl">
        <Sidebar />
        <main className="flex-1 min-w-0 border-x border-border min-h-screen flex items-center justify-center">
          <div className="text-center"><p className="text-muted-foreground mb-4">{t("notifications.loginPrompt")}</p><Link href="/login" className="text-primary hover:underline">{t("common.login")}</Link></div>
        </main>
        <MobileNav />
      </div>
    );
  }

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <div className={`w-full md:w-[400px] border-x border-border min-h-screen flex flex-col pb-14 md:pb-0 ${selectedConversation ? "hidden md:flex" : "flex"}`}>
        <ConversationList conversations={conversations} selectedId={selectedConversation?.id || null} searchQuery={searchQuery} setSearchQuery={setSearchQuery} loading={loading} onSelect={handleSelectConversation} />
      </div>
      <div className={`flex-1 min-w-0 border-r border-border min-h-screen flex-col pb-14 md:pb-0 ${selectedConversation ? "flex" : "hidden md:flex"}`}>
        <MessageArea conversation={selectedConversation} messages={messages} currentUserId={currentUserId} onBack={() => setSelectedConversation(null)} />
      </div>
      <MobileNav />
    </div>
  );
}
