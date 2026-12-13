"use client";

import { useEffect, useRef, useCallback } from "react";

interface AutosaveOptions {
  key: string;
  delay?: number;
  onRestore?: (content: string) => void;
}

export function useAutosave(content: string, options: AutosaveOptions) {
  const { key, delay = 5000, onRestore } = options;
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastSavedRef = useRef<string>("");

  // 自動保存
  useEffect(() => {
    if (content === lastSavedRef.current) return;

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = setTimeout(() => {
      if (content.trim()) {
        localStorage.setItem(`autosave_${key}`, content);
        localStorage.setItem(`autosave_${key}_time`, Date.now().toString());
        lastSavedRef.current = content;
      } else {
        localStorage.removeItem(`autosave_${key}`);
        localStorage.removeItem(`autosave_${key}_time`);
      }
    }, delay);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [content, key, delay]);

  // 復元
  const restore = useCallback(() => {
    const saved = localStorage.getItem(`autosave_${key}`);
    if (saved && onRestore) {
      onRestore(saved);
      lastSavedRef.current = saved;
    }
    return saved;
  }, [key, onRestore]);

  // クリア
  const clear = useCallback(() => {
    localStorage.removeItem(`autosave_${key}`);
    localStorage.removeItem(`autosave_${key}_time`);
    lastSavedRef.current = "";
  }, [key]);

  // 保存済みかチェック
  const hasSaved = useCallback(() => {
    return !!localStorage.getItem(`autosave_${key}`);
  }, [key]);

  // 保存時刻を取得
  const getSavedTime = useCallback(() => {
    const time = localStorage.getItem(`autosave_${key}_time`);
    return time ? new Date(parseInt(time)) : null;
  }, [key]);

  return { restore, clear, hasSaved, getSavedTime };
}
