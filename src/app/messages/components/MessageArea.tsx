"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, MoreHorizontal, Send, Image, X, Smile, LogOut } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useI18n } from "@/lib/context/I18nContext";
import { DATE_FNS_LOCALES } from "@/lib/i18n/dateFns";
import { intlLocale } from "@/lib/i18n";
import { authHeaders } from "@/lib/apiAuth";
import { parseDbDate } from "@/lib/utils/date";
import { copyToClipboard } from "@/lib/clipboard";
import { TranslateText } from "@/components/common/TranslateText";

interface MessageReaction { emoji: string; count: number; users: { user_id: number; username: string }[]; }
interface Message { id: number; content: string; sender_id: number; is_read: boolean; created_at: string; image_url: string | null; username: string; display_name: string; avatar_url: string | null; reactions?: MessageReaction[]; is_filtered?: boolean; }
interface Participant { id: number; username: string; display_name: string; avatar_url: string | null; }
interface Conversation { id: number; is_group?: number | boolean; group_name?: string | null; participants: Participant[]; }

interface MessageAreaProps {
  conversation: Conversation | null;
  messages: Message[];
  currentUserId: number | null;
  onBack: () => void;
  onSend?: (content: string, imageUrl: string | null) => Promise<boolean>;
  onReaction?: (messageId: number, emoji: string) => void;
  onDelete?: (messageId: number) => void;
  onLeave?: () => void;
}

const QUICK_REACTIONS = ["❤️", "👍", "😂", "😮", "😢", "🔥"];

export function MessageArea({ conversation, messages, currentUserId, onBack, onSend, onReaction, onDelete, onLeave }: MessageAreaProps) {
  const { t, locale, formatNumber } = useI18n();
  const [newMessage, setNewMessage] = useState("");
  const [messageImage, setMessageImage] = useState<File | null>(null);
  const [messageImagePreview, setMessageImagePreview] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState<number | null>(null);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [copiedConversationLink, setCopiedConversationLink] = useState(false);
  const [sending, setSending] = useState(false);
  // アップロード済み画像のURL。送信失敗時に同じ画像を再アップロードしないため保持する。
  const uploadedImageUrlRef = useRef<string | null>(null);
  // state の反映を待たずに画像アップロード中の連打を止める同期ガード
  const sendingRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);

  // 会話を開いたとき・新着時に最新メッセージが見える位置までスクロールする
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: "end" });
    composerRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length, conversation?.id]);

  const formatTime = (dateString: string) => {
    const date = parseDbDate(dateString);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return date.toLocaleTimeString(intlLocale(locale), { hour: "2-digit", minute: "2-digit" });
    if (diffDays < 7) return formatDistanceToNow(date, { locale: DATE_FNS_LOCALES[locale], addSuffix: false });
    return date.toLocaleDateString(intlLocale(locale), { month: "short", day: "numeric" });
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMessageImage(file);
    uploadedImageUrlRef.current = null;
    const reader = new FileReader();
    reader.onload = () => setMessageImagePreview(reader.result as string);
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSend = async () => {
    if (sendingRef.current) return;
    if (!newMessage.trim() && !messageImage) return;
    // 画像アップロード中も含めて二重送信を防ぐ（setSending の反映を待たない）
    sendingRef.current = true;
    setSending(true);
    try {
      let imageUrl: string | null = uploadedImageUrlRef.current;
      if (messageImage && !imageUrl) {
        const formData = new FormData();
        formData.append("file", messageImage);
        formData.append("type", "message");
        const uploadRes = await fetch("/api/upload", { method: "POST", headers: authHeaders(), body: formData });
        if (!uploadRes.ok) {
          const data = await uploadRes.json().catch(() => ({}));
          alert(data.error || t("messages.uploadFailed"));
          return;
        }
        const uploadData = await uploadRes.json();
        if (!uploadData.url) { alert(t("messages.uploadFailed")); return; }
        imageUrl = uploadData.url;
        // 送信に失敗しても、再試行時に同じ画像を再アップロードしない
        uploadedImageUrlRef.current = imageUrl;
      }
      const sent = onSend ? await onSend(newMessage.trim(), imageUrl) : false;
      if (sent) {
        setNewMessage("");
        setMessageImage(null);
        setMessageImagePreview(null);
        uploadedImageUrlRef.current = null;
      }
    } catch {
      alert(t("messages.sendFailed"));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };
  if (!conversation) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold mb-2">{t("messages.selectTitle")}</h2>
          <p className="text-muted-foreground mb-4">{t("messages.selectNote")}</p>
        </div>
      </div>
    );
  }

  const participant = conversation.participants[0];
  const isGroup = !!conversation.is_group || conversation.participants.length > 1;
  const headerName = isGroup ? (conversation.group_name || t("common.group")) : (participant?.display_name || t("messages.deletedUser"));

  return (
    <>
      <div className="sticky top-0 z-20 bg-background border-b border-border px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} className="md:hidden p-2.5 -ml-2.5 rounded-full hover:bg-secondary" aria-label={t("nav.back")}><ArrowLeft className="h-5 w-5" /></button>
          <img src={participant?.avatar_url || "/default-avatar-v3.png"} alt="" className="h-8 w-8 rounded-full object-cover" />
          <div className="flex flex-col min-w-0">
            <span className="font-bold truncate">{headerName}</span>
            {!isGroup && participant?.username && <span className="text-xs text-muted-foreground truncate">@{participant.username}</span>}
          </div>
          {isGroup && <span className="text-xs text-muted-foreground">{t("messages.membersCount", { count: formatNumber(conversation.participants.length + 1) })}</span>}
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowOptionsMenu((prev) => !prev)}
            className="p-2 rounded-full hover:bg-secondary"
            aria-label={t("messages.conversationMenu")}
            aria-haspopup="menu"
            aria-expanded={showOptionsMenu}
          >
            <MoreHorizontal className="h-5 w-5" />
          </button>
          {showOptionsMenu && (
            <div
              role="menu"
              className="absolute right-0 top-full z-50 mt-1 w-56 rounded-xl border border-border bg-background py-2 shadow-xl"
            >
              {!isGroup && (
                <a
                  role="menuitem"
                  href={participant ? `/${participant.username}` : "#"}
                  className="block px-4 py-2 text-sm text-foreground hover:bg-secondary/60"
                  onClick={() => setShowOptionsMenu(false)}
                >
                  {t("messages.openProfile")}
                </a>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={async () => {
                  const ok = await copyToClipboard(window.location.href);
                  if (ok) {
                    setCopiedConversationLink(true);
                    setTimeout(() => setCopiedConversationLink(false), 2000);
                  } else {
                    alert(t("messages.copyFailed"));
                  }
                  setShowOptionsMenu(false);
                }}
                className="block w-full px-4 py-2 text-left text-sm text-foreground hover:bg-secondary/60"
              >
                {copiedConversationLink ? t("messages.linkCopied") : t("messages.copyLink")}
              </button>
              {isGroup && onLeave && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowOptionsMenu(false);
                    if (window.confirm(t("messages.leaveGroupConfirm"))) onLeave();
                  }}
                  className="flex w-full items-center gap-2 border-t border-border px-4 py-2 text-left text-sm text-destructive hover:bg-secondary/60"
                >
                  <LogOut className="h-4 w-4" />
                  {t("messages.leaveGroup")}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => {
          const isOwn = msg.sender_id === currentUserId;
          return (
            <div key={msg.id} className={`flex ${isOwn ? "justify-end" : "justify-start"} group`}>
              <div className={`max-w-[70%] ${isOwn ? "order-2" : ""}`}>
                {!isOwn && <img src={msg.avatar_url || "/default-avatar-v3.png"} alt="" className="h-8 w-8 rounded-full object-cover mb-1" />}
                <div className="relative">
                  <div className={`rounded-2xl px-4 py-2 ${isOwn ? "bg-primary text-white rounded-br-sm" : "bg-secondary text-foreground rounded-bl-sm"}`}>
                    {msg.is_filtered ? (
                      <p className="text-sm italic text-muted-foreground">{t("messages.spamHidden")}</p>
                    ) : (
                      <>
                        {msg.image_url && <img src={msg.image_url} alt={t("messages.sentImage")} className="max-w-full rounded-lg mb-2 max-h-60 object-contain" />}
                        {msg.content && <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{msg.content}</p>}
                        {msg.content && !isOwn && <TranslateText text={msg.content} buttonClassName="text-xs underline opacity-80 hover:opacity-100 mt-0.5" renderTranslated={(tr) => <p className="mt-1 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{tr}</p>} />}
                      </>
                    )}
                  </div>
                  {msg.reactions && msg.reactions.length > 0 && (
                    <div className={`flex gap-1 mt-1 ${isOwn ? "justify-end" : "justify-start"}`}>
                      {msg.reactions.map((r) => onReaction ? (
                        <button key={r.emoji} type="button" onClick={() => onReaction(msg.id, r.emoji)} className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary/80 hover:bg-secondary text-xs" title={r.users.map(u => u.username).join(", ")}>
                          <span>{r.emoji}</span>{r.count > 1 && <span>{r.count}</span>}
                        </button>
                      ) : (
                        <span key={r.emoji} className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary/80 text-xs" title={r.users.map(u => u.username).join(", ")}>
                          <span>{r.emoji}</span>{r.count > 1 && <span>{r.count}</span>}
                        </span>
                      ))}
                    </div>
                  )}
                  {onReaction && <button type="button" onClick={() => setShowEmojiPicker(showEmojiPicker === msg.id ? null : msg.id)} className={`absolute ${isOwn ? "-left-8" : "-right-8"} top-0 p-1 rounded-full hover:bg-secondary opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 sm:focus-visible:opacity-100 transition-opacity`} aria-label="リアクションを追加"><Smile className="h-4 w-4 text-muted-foreground" /></button>}
                  {showEmojiPicker === msg.id && (
                    <div className={`absolute ${isOwn ? "right-full mr-2" : "left-full ml-2"} top-0 bg-background border border-border rounded-full shadow-lg p-1 flex gap-1 z-10`}>
                      {QUICK_REACTIONS.map((emoji) => (<button key={emoji} type="button" onClick={() => { onReaction?.(msg.id, emoji); setShowEmojiPicker(null); }} className="p-1.5 hover:bg-secondary rounded-full text-lg">{emoji}</button>))}
                    </div>
                  )}
                  {isOwn && onDelete && (
                    <button type="button" onClick={() => { if (confirm(t("messages.deleteConfirm"))) onDelete?.(msg.id); }} className="absolute -left-16 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-secondary opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 sm:focus-visible:opacity-100 transition-opacity" aria-label="メッセージを削除">
                      <svg className="h-4 w-4 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  )}
                </div>
                <p className={`text-xs text-muted-foreground mt-1 ${isOwn ? "text-right" : ""}`}>{formatTime(msg.created_at)}{isOwn && msg.is_read && ` · ${t("messages.read")}`}</p>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>
      {onSend && <div ref={composerRef} className="border-t border-border p-4">
        {messageImagePreview && (
          <div className="relative inline-block mb-3">
            <img src={messageImagePreview} alt={t("messages.sentImage")} className="max-h-32 rounded-lg" />
            <button type="button" onClick={() => { setMessageImage(null); setMessageImagePreview(null); uploadedImageUrlRef.current = null; }} className="absolute -top-2 -right-2 p-1 rounded-full bg-black/70 text-white hover:bg-black/90" aria-label="画像を削除"><X className="h-4 w-4" /></button>
          </div>
        )}
        <div className="flex items-center gap-3">
          <input ref={imageInputRef} type="file" accept="image/*" onChange={handleImageSelect} className="hidden" aria-label={t("messages.selectImage")} />
          <button type="button" onClick={() => imageInputRef.current?.click()} className="p-3 rounded-full hover:bg-secondary text-primary" aria-label={t("messages.selectImage")}><Image className="h-5 w-5" /></button>
          <input type="text" placeholder={t("messages.sendPlaceholder")} value={newMessage} onChange={(e) => setNewMessage(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && handleSend()} className="flex-1 bg-secondary rounded-full py-3 px-4 text-sm outline-none focus:bg-background focus:ring-2 focus:ring-primary" />
          <button type="button" onClick={handleSend} disabled={sending || (!newMessage.trim() && !messageImage)} className="p-3 rounded-full bg-primary text-white hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed" aria-label="送信"><Send className="h-5 w-5" /></button>
        </div>
      </div>}
    </>
  );
}
