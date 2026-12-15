"use client";

import { useState, useEffect, useRef, useCallback } from "react";

interface User {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

interface MentionAutocompleteProps {
  inputRef: React.RefObject<HTMLElement>;
  onSelect: (username: string) => void;
  trigger?: string;
}

export function MentionAutocomplete({
  inputRef,
  onSelect,
  trigger = "@",
}: MentionAutocompleteProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  const searchUsers = useCallback(async (q: string) => {
    if (q.length < 1) {
      setUsers([]);
      return;
    }

    try {
      const res = await fetch(`/api/users/search?q=${encodeURIComponent(q)}&limit=5`);
      if (res.ok) {
        const data = await res.json();
        setUsers(data);
        setSelectedIndex(0);
      }
    } catch (e) {
      console.error("Search error:", e);
    }
  }, []);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;

    const handleInput = () => {
      const text = input.innerText || (input as HTMLInputElement).value || "";
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return;

      const range = selection.getRangeAt(0);
      const cursorPos = range.startOffset;

      // カーソル位置より前のテキストを取得
      const textBeforeCursor = text.slice(0, cursorPos);
      
      // @の後の文字列を検出
      const mentionMatch = textBeforeCursor.match(new RegExp(`${trigger}([\\w]*)$`));

      if (mentionMatch) {
        const mentionQuery = mentionMatch[1];
        setQuery(mentionQuery);
        setIsOpen(true);
        searchUsers(mentionQuery);

        // ポップアップの位置を計算
        const rect = input.getBoundingClientRect();
        const inputRect = range.getBoundingClientRect();
        setPosition({
          top: inputRect.bottom - rect.top + 5,
          left: inputRect.left - rect.left,
        });
      } else {
        setIsOpen(false);
        setQuery("");
        setUsers([]);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen || users.length === 0) return;

      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          setSelectedIndex((prev) => (prev + 1) % users.length);
          break;
        case "ArrowUp":
          e.preventDefault();
          setSelectedIndex((prev) => (prev - 1 + users.length) % users.length);
          break;
        case "Enter":
        case "Tab":
          if (users[selectedIndex]) {
            e.preventDefault();
            handleSelect(users[selectedIndex].username);
          }
          break;
        case "Escape":
          setIsOpen(false);
          break;
      }
    };

    input.addEventListener("input", handleInput);
    input.addEventListener("keydown", handleKeyDown);

    return () => {
      input.removeEventListener("input", handleInput);
      input.removeEventListener("keydown", handleKeyDown);
    };
  }, [inputRef, isOpen, users, selectedIndex, trigger, searchUsers]);

  const handleSelect = (username: string) => {
    onSelect(username);
    setIsOpen(false);
    setQuery("");
    setUsers([]);
  };

  // 外部クリックで閉じる
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  if (!isOpen || users.length === 0) return null;

  return (
    <div
      ref={containerRef}
      className="absolute z-50 bg-background border border-border rounded-xl shadow-lg overflow-hidden min-w-[200px] max-w-[300px]"
      style={{ top: position.top, left: position.left }}
    >
      {users.map((user, index) => (
        <button
          key={user.id}
          type="button"
          onClick={() => handleSelect(user.username)}
          className={`flex items-center gap-3 w-full px-3 py-2 text-left transition-colors ${
            index === selectedIndex ? "bg-secondary" : "hover:bg-secondary/50"
          }`}
        >
          <img
            src={user.avatar_url || "/default-avatar-v2.png"}
            alt={user.display_name}
            className="h-8 w-8 rounded-full object-cover"
          />
          <div className="flex-1 min-w-0">
            <p className="font-bold text-sm truncate">{user.display_name}</p>
            <p className="text-muted-foreground text-xs truncate">@{user.username}</p>
          </div>
        </button>
      ))}
    </div>
  );
}
