"use client";

import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { useMaxPostLength } from "@/lib/hooks/useMaxPostLength";
import { Image, Smile, CalendarClock, List, AlignLeft } from "lucide-react";
import { ThreadComposer } from "@/components/feed/ThreadComposer";
import { MediaPreview } from "@/components/feed/PostComposer/MediaPreview";
import { PollCreator } from "@/components/feed/PostComposer/PollCreator";
import { SchedulerSection } from "@/components/feed/PostComposer/SchedulerSection";
import { DraftsDropdown } from "@/components/feed/PostComposer/DraftsDropdown";
import { AltTextModal } from "@/components/feed/PostComposer/AltTextModal";
import { useAuth } from "@/lib/context/AuthContext";

const EmojiPicker = lazy(() => import("@emoji-mart/react").then((mod) => ({ default: mod.default })));
import data from "@emoji-mart/data";

interface Draft {
  id: number;
  content: string;
  image_url: string | null;
  created_at: string;
}

interface MediaAlt {
  index: number;
  alt: string;
}

interface PostComposerProps {
  onPostCreated?: () => void;
}

export function PostComposer({ onPostCreated }: PostComposerProps) {
  const maxPostLength = useMaxPostLength();
  const { user, getAuthHeaders, refreshAccessToken } = useAuth();
  const [content, setContent] = useState("");
  const [isPosting, setIsPosting] = useState(false);
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [mediaPreviews, setMediaPreviews] = useState<string[]>([]);
  const [mediaTypes, setMediaTypes] = useState<("image" | "video" | "audio" | "gif")[]>([]);
  const [mediaAlts, setMediaAlts] = useState<MediaAlt[]>([]);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showPollCreator, setShowPollCreator] = useState(false);
  const [showScheduler, setShowScheduler] = useState(false);
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [pollDays, setPollDays] = useState(1);
  const [pollHours, setPollHours] = useState(0);
  const [scheduledDate, setScheduledDate] = useState("");
  const [scheduledTime, setScheduledTime] = useState("");
  const [showDrafts, setShowDrafts] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [showThreadComposer, setShowThreadComposer] = useState(false);
  const [editingAltIndex, setEditingAltIndex] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  const isEmpty = content.trim().length === 0 && mediaFiles.length === 0 && !showPollCreator;

  const processFiles = (files: File[]) => {
    if (files.length === 0) return;
    const remainingSlots = 4 - mediaFiles.length;
    const filesToAdd = files.slice(0, remainingSlots);

    filesToAdd.forEach((file) => {
      const type = file.type;
      let detectedType: "image" | "video" | "audio" | "gif" | null = null;
      if (type === "image/gif") detectedType = "gif";
      else if (type.startsWith("image/")) detectedType = "image";
      else if (type.startsWith("video/")) detectedType = "video";
      else if (type.startsWith("audio/")) detectedType = "audio";

      if (detectedType) {
        setMediaFiles((prev) => [...prev, file]);
        setMediaTypes((prev) => [...prev, detectedType!]);
        const reader = new FileReader();
        reader.onload = () => setMediaPreviews((prev) => [...prev, reader.result as string]);
        reader.readAsDataURL(file);
      }
    });
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    processFiles(files);
    e.target.value = "";
  };

  const removeMedia = (index: number) => {
    setMediaFiles((prev) => prev.filter((_, i) => i !== index));
    setMediaPreviews((prev) => prev.filter((_, i) => i !== index));
    setMediaTypes((prev) => prev.filter((_, i) => i !== index));
    setMediaAlts((prev) =>
      prev.filter((a) => a.index !== index).map((a) => ({ ...a, index: a.index > index ? a.index - 1 : a.index }))
    );
  };

  const removeAllMedia = () => {
    setMediaFiles([]);
    setMediaPreviews([]);
    setMediaTypes([]);
    setMediaAlts([]);
  };

  const updateMediaAlt = (index: number, alt: string) => {
    setMediaAlts((prev) => {
      const existing = prev.find((a) => a.index === index);
      if (existing) return prev.map((a) => (a.index === index ? { ...a, alt } : a));
      return [...prev, { index, alt }];
    });
  };

  const getMediaAlt = (index: number): string => mediaAlts.find((a) => a.index === index)?.alt || "";

  const onEmojiSelect = (emoji: { native: string }) => {
    const editor = editorRef.current;
    if (editor) {
      editor.focus();
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        range.deleteContents();
        const textNode = document.createTextNode(emoji.native);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.setEndAfter(textNode);
        selection.removeAllRanges();
        selection.addRange(range);
      } else {
        editor.innerText += emoji.native;
      }
      setContent(editor.innerText);
    }
  };

  const handleEditorInput = () => {
    if (editorRef.current) setContent(editorRef.current.innerText);
  };

  // プレーンテキストのみペースト（改行を保持）
  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      
      // 改行を<br>に変換して挿入
      const lines = text.split('\n');
      const fragment = document.createDocumentFragment();
      lines.forEach((line, index) => {
        fragment.appendChild(document.createTextNode(line));
        if (index < lines.length - 1) {
          fragment.appendChild(document.createElement('br'));
        }
      });
      range.insertNode(fragment);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    if (editorRef.current) {
      // innerTextは<br>を改行として認識する
      setContent(editorRef.current.innerText);
    }
  };

  const fetchDrafts = async () => {
    if (!user) return;
    try {
      const authHeaders = getAuthHeaders();
      const res = await fetch(`/api/drafts?userId=${user.id}`, {
        headers: authHeaders,
      });
      if (res.ok) setDrafts(await res.json());
    } catch {
      /* ignore */
    }
  };

  const handleSaveDraft = async () => {
    if (!content.trim() || isSavingDraft) return;
    if (!user) return;
    setIsSavingDraft(true);
    try {
      const authHeaders = getAuthHeaders();
      const res = await fetch("/api/drafts", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({ userId: user.id, content: content.trim() }),
      });
      if (res.ok) {
        setContent("");
        if (editorRef.current) editorRef.current.innerHTML = "";
        fetchDrafts();
      } else {
        const d = await res.json().catch(() => ({}));
        alert(d.error || "下書きの保存に失敗しました");
      }
    } catch {
      alert("下書きの保存に失敗しました");
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleLoadDraft = (draft: Draft) => {
    setContent(draft.content);
    if (editorRef.current) editorRef.current.innerText = draft.content;
    setShowDrafts(false);
  };

  const handleDeleteDraft = async (draftId: number) => {
    if (!user) return;
    try {
      const authHeaders = getAuthHeaders();
      await fetch("/api/drafts", {
        method: "DELETE",
        headers: { 
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({ userId: user.id, draftId }),
      });
      setDrafts(drafts.filter((d) => d.id !== draftId));
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    if (showDrafts) fetchDrafts();
  }, [showDrafts]);

  const handlePost = async () => {
    if (isEmpty || isPosting) return;
    setIsPosting(true);
    try {
      // 認証チェック - AuthContextから取得
      if (!user) {
        alert("ログインしてください");
        window.location.href = "/";
        return;
      }

      // 認証ヘッダーを取得
      let authHeaders = getAuthHeaders();
      
      // トークンがない場合はリフレッシュを試みる
      if (!authHeaders["Authorization"] || !authHeaders["X-CSRF-Token"]) {
        const newToken = await refreshAccessToken();
        if (newToken) {
          // リフレッシュ成功後に再取得
          authHeaders = getAuthHeaders();
        }
      }
      
      // それでもトークンがない場合はエラー
      if (!authHeaders["Authorization"] || !authHeaders["X-CSRF-Token"]) {
        alert("セッションが期限切れです。再ログインしてください。");
        window.location.href = "/";
        return;
      }

      let imageUrl = null;
      if (mediaFiles.length > 0) {
        const uploadedUrls: string[] = [];
        for (const file of mediaFiles) {
          const formData = new FormData();
          formData.append("file", file);
          formData.append("type", "post");
          const uploadRes = await fetch("/api/upload", { 
            method: "POST", 
            body: formData,
            headers: authHeaders,
          });
          if (uploadRes.ok) {
            const uploadData = await uploadRes.json();
            uploadedUrls.push(uploadData.url);
          } else {
            const errorData = await uploadRes.json().catch(() => ({}));
            console.error("Upload failed:", uploadRes.status, errorData);
            alert(`メディアのアップロードに失敗しました: ${errorData.error || "不明なエラー"}`);
            setIsPosting(false);
            return;
          }
        }
        imageUrl = uploadedUrls.length > 0 ? uploadedUrls.join(",") : null;
      }

      const altTexts =
        mediaAlts.length > 0
          ? JSON.stringify(
              mediaAlts.reduce((acc, alt) => {
                acc[alt.index] = alt.alt;
                return acc;
              }, {} as Record<number, string>)
            )
          : null;

      // userIdはサーバー側でJWTから取得するため送信不要
      const postData: Record<string, unknown> = {
        content: content.trim(),
        imageUrl,
        imageAlt: altTexts,
      };
      if (showPollCreator && pollOptions.filter((o) => o.trim()).length >= 2) {
        postData.poll = {
          options: pollOptions.filter((o) => o.trim()),
          duration: pollDays * 24 * 60 + pollHours * 60,
        };
      }
      if (showScheduler && scheduledDate && scheduledTime) {
        postData.scheduledAt = new Date(`${scheduledDate}T${scheduledTime}`).toISOString();
      }

      const response = await fetch("/api/posts", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify(postData),
      });
      if (response.ok) {
        setContent("");
        if (editorRef.current) editorRef.current.innerHTML = "";
        removeAllMedia();
        setShowPollCreator(false);
        setShowScheduler(false);
        setPollOptions(["", ""]);
        setPollDays(1);
        setPollHours(0);
        setScheduledDate("");
        setScheduledTime("");
        onPostCreated?.();
      } else {
        const error = await response.json();
        alert(`投稿に失敗しました: ${error.message || error.error}`);
      }
    } catch {
      /* ignore */
    } finally {
      setIsPosting(false);
    }
  };

  return (
    <div
      className={`border-b border-border p-4 transition-colors ${isDragging ? "bg-primary/10 border-primary" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
      onDragLeave={(e) => { e.preventDefault(); setIsDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setIsDragging(false); processFiles(Array.from(e.dataTransfer.files)); }}
    >
      {isDragging && (
        <div className="absolute inset-0 flex items-center justify-center bg-primary/10 border-2 border-dashed border-primary rounded-lg z-10 pointer-events-none">
          <p className="text-primary font-bold">ここにドロップして画像を追加</p>
        </div>
      )}
      <div className="flex gap-4">
        <img src={user?.avatarUrl || "/default-avatar-v3.png"} alt="アバター" className="h-10 w-10 flex-shrink-0 rounded-full object-cover" />
        <div className="flex-1 min-w-0">
          <div
            ref={editorRef}
            contentEditable
            onInput={handleEditorInput}
            onPaste={handlePaste}
            className="w-full min-h-[56px] bg-transparent text-xl outline-none empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground"
            data-placeholder="いまどうしてる？"
          />
          <MediaPreview previews={mediaPreviews} types={mediaTypes} files={mediaFiles} getAlt={getMediaAlt} onRemove={removeMedia} onEditAlt={setEditingAltIndex} />
          {mediaFiles.length > 0 && mediaFiles.length < 4 && <p className="text-xs text-muted-foreground mt-1">あと{4 - mediaFiles.length}枚追加できます</p>}
          {showPollCreator && <PollCreator options={pollOptions} setOptions={setPollOptions} days={pollDays} setDays={setPollDays} hours={pollHours} setHours={setPollHours} onClose={() => setShowPollCreator(false)} />}
          {showScheduler && <SchedulerSection date={scheduledDate} setDate={setScheduledDate} time={scheduledTime} setTime={setScheduledTime} onClose={() => setShowScheduler(false)} />}
          {showEmojiPicker && (
            <div className="mt-2">
              <Suspense fallback={<div className="p-4 text-center text-muted-foreground">読み込み中...</div>}>
                <EmojiPicker data={data} onEmojiSelect={onEmojiSelect} locale="ja" theme="light" />
              </Suspense>
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-y-2">
            <div className="flex flex-wrap gap-1 text-primary">
              <input ref={fileInputRef} type="file" accept="image/*,video/*,audio/*,.gif" onChange={handleFileSelect} className="hidden" aria-label="メディアファイルを選択" multiple />
              <button type="button" onClick={() => fileInputRef.current?.click()} className="rounded-full p-2 hover:bg-primary/10 transition-colors" aria-label="メディアを追加"><Image className="h-5 w-5" /></button>
              <button type="button" onClick={() => { setShowPollCreator(!showPollCreator); setShowScheduler(false); }} className={`rounded-full p-2 hover:bg-primary/10 transition-colors ${showPollCreator ? "bg-primary/10" : ""}`} aria-label="投票を作成"><List className="h-5 w-5" /></button>
              <button type="button" onClick={() => setShowEmojiPicker(!showEmojiPicker)} className={`rounded-full p-2 hover:bg-primary/10 transition-colors ${showEmojiPicker ? "bg-primary/10" : ""}`} aria-label="絵文字を追加"><Smile className="h-5 w-5" /></button>
              <button type="button" onClick={() => { setShowScheduler(!showScheduler); setShowPollCreator(false); }} className={`rounded-full p-2 hover:bg-primary/10 transition-colors ${showScheduler ? "bg-primary/10" : ""}`} aria-label="予約設定"><CalendarClock className="h-5 w-5" /></button>
              <DraftsDropdown show={showDrafts} setShow={setShowDrafts} drafts={drafts} content={content} isSaving={isSavingDraft} onSave={handleSaveDraft} onLoad={handleLoadDraft} onDelete={handleDeleteDraft} />
            </div>
            <div className="flex items-center gap-3">
              {content.length > 0 && (
                <div className="flex items-center gap-2">
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="10" fill="none" stroke={content.length > maxPostLength ? "#f4212e" : content.length > maxPostLength - 20 ? "#ffd400" : "currentColor"} strokeWidth="2" className="text-muted-foreground/30" />
                    <circle cx="12" cy="12" r="10" fill="none" stroke={content.length > maxPostLength ? "#f4212e" : content.length > maxPostLength - 20 ? "#ffd400" : "#1d9bf0"} strokeWidth="2" strokeDasharray={`${Math.min(content.length / maxPostLength, 1) * 62.83} 62.83`} strokeLinecap="round" transform="rotate(-90 12 12)" />
                  </svg>
                  {content.length > maxPostLength - 20 && <span className={`text-sm ${content.length > maxPostLength ? "text-red-500" : "text-yellow-500"}`}>{maxPostLength - content.length}</span>}
                </div>
              )}
              <button type="button" onClick={() => setShowThreadComposer(true)} className="rounded-full p-2 hover:bg-primary/10 transition-colors text-primary" aria-label="スレッドを作成" title="スレッドを作成"><AlignLeft className="h-5 w-5" /></button>
              <button type="button" onClick={handlePost} disabled={isEmpty || isPosting || content.length > maxPostLength} className="post-button rounded-full px-4 py-1.5 font-bold whitespace-nowrap disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100 disabled:cursor-not-allowed">
                {isPosting ? "投稿中..." : showScheduler && scheduledDate ? "予約する" : "ポストする"}
              </button>
            </div>
          </div>
        </div>
      </div>
      {editingAltIndex !== null && (
        <AltTextModal
          index={editingAltIndex}
          preview={mediaPreviews[editingAltIndex]}
          alt={getMediaAlt(editingAltIndex)}
          onSave={(alt: string) => { updateMediaAlt(editingAltIndex, alt); setEditingAltIndex(null); }}
          onClose={() => setEditingAltIndex(null)}
        />
      )}
      {showThreadComposer && (
        <ThreadComposer
          isOpen={showThreadComposer}
          onClose={() => setShowThreadComposer(false)}
          onThreadCreated={onPostCreated}
        />
      )}
    </div>
  );
}
