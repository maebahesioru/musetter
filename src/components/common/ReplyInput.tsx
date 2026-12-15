"use client";

import type { Ref } from "react";

interface ReplyInputProps {
  avatarUrl: string | null;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  isSubmitting: boolean;
  placeholder?: string;
  /** 外から入力欄へフォーカスするための参照 */
  inputRef?: Ref<HTMLInputElement>;
}

export function ReplyInput({
  avatarUrl,
  value,
  onChange,
  onSubmit,
  isSubmitting,
  placeholder = "返信をポスト",
  inputRef,
}: ReplyInputProps) {
  return (
    <div className="flex items-center gap-3 py-3 border-b border-border">
      <img
        src={avatarUrl || "/default-avatar-v3.png"}
        alt="あなた"
        className="h-10 w-10 shrink-0 rounded-full object-cover"
      />
      <input
        ref={inputRef}
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 text-foreground placeholder-muted-foreground outline-none text-[17px] bg-transparent"
      />
      <button
        type="button"
        disabled={!value.trim() || isSubmitting}
        onClick={onSubmit}
        className="shrink-0 whitespace-nowrap px-4 py-1.5 rounded-full bg-primary text-primary-foreground font-bold text-sm hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isSubmitting ? "送信中..." : "返信"}
      </button>
    </div>
  );
}
