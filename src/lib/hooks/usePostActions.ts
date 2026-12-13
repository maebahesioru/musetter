"use client";

import { useState, useCallback, useRef } from "react";
import { useAuth } from "@/lib/context/AuthContext";

interface UsePostActionsProps {
  postId: number;
  initialLiked?: boolean;
  initialDisliked?: boolean;
  initialRetweeted?: boolean;
  initialBookmarked?: boolean;
  initialLikesCount?: number;
  initialDislikesCount?: number;
  initialRetweetsCount?: number;
  initialBookmarksCount?: number;
  onBookmarkChange?: () => void;
}

/**
 * 楽観的更新つきトグル。
 *
 * クリックした瞬間に表示を反転させ、サーバーとの整合は裏で取る。
 * - 成功: 確認済み状態を更新（表示は変わらないのでチラつかない）
 * - 失敗: 確認済み状態へ静かに巻き戻す
 * - 連打: intent が確定値と一致するまでループで追従するので、取りこぼさない
 */
function useOptimisticToggle(
  endpoint: string,
  initialOn: boolean,
  initialCount: number,
  getHeaders: () => Record<string, string>,
  guard: () => boolean,
  onSettled?: () => void
) {
  const [intent, setIntent] = useState(initialOn);
  const [confirmed, setConfirmed] = useState({ on: initialOn, count: initialCount });
  const intentRef = useRef(initialOn);
  const confirmedRef = useRef({ on: initialOn, count: initialCount });
  const inFlight = useRef(false);

  const reconcile = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      while (intentRef.current !== confirmedRef.current.on) {
        const want = intentRef.current;
        let res: Response;
        try {
          res = await fetch(endpoint, {
            method: want ? "POST" : "DELETE",
            headers: getHeaders(),
            // すぐ離脱・リロードしてもリクエストが打ち切られないようにする
            keepalive: true,
          });
        } catch {
          // 通信断: 確定済みの状態へ戻す
          intentRef.current = confirmedRef.current.on;
          setIntent(confirmedRef.current.on);
          return;
        }
        if (!res.ok) {
          // 400/404 は「すでにその状態」の可能性が高いので確定扱いで進める
          if (res.status === 400 || res.status === 404) {
            const settled = { on: want, count: confirmedRef.current.count + (want ? 1 : -1) };
            confirmedRef.current = settled;
            setConfirmed(settled);
            onSettled?.();
            continue;
          }
          // 401/429/5xx: サーバーが受け付けなかったので表示も戻す
          intentRef.current = confirmedRef.current.on;
          setIntent(confirmedRef.current.on);
          return;
        }
        const next = { on: want, count: confirmedRef.current.count + (want ? 1 : -1) };
        confirmedRef.current = next;
        setConfirmed(next);
        onSettled?.();
      }
    } finally {
      inFlight.current = false;
    }
  }, [endpoint, getHeaders, onSettled]);

  const toggle = useCallback(() => {
    if (!guard()) return;
    const next = !intentRef.current;
    intentRef.current = next;
    setIntent(next);
    void reconcile();
  }, [guard, reconcile]);

  // 排他の解除（いいね↔タタナイ）
  const forceOff = useCallback(() => {
    if (!intentRef.current) return;
    intentRef.current = false;
    setIntent(false);
    void reconcile();
  }, [reconcile]);

  // サーバー値での初期化（詳細ページが取得後に呼ぶ）
  const setOn = useCallback((value: boolean) => {
    intentRef.current = value;
    setIntent(value);
    const next = { on: value, count: confirmedRef.current.count };
    confirmedRef.current = next;
    setConfirmed(next);
  }, []);

  const setCount = useCallback((value: number) => {
    const next = { on: confirmedRef.current.on, count: Math.max(0, value) };
    confirmedRef.current = next;
    setConfirmed(next);
  }, []);

  // 表示カウント = 確定値 + まだ送っていない差分
  const count = Math.max(0, confirmed.count + (intent ? 1 : 0) - (confirmed.on ? 1 : 0));

  return { on: intent, count, toggle, forceOff, setOn, setCount };
}

export function usePostActions({
  postId,
  initialLiked = false,
  initialDisliked = false,
  initialRetweeted = false,
  initialBookmarked = false,
  initialLikesCount = 0,
  initialDislikesCount = 0,
  initialRetweetsCount = 0,
  initialBookmarksCount = 0,
  onBookmarkChange,
}: UsePostActionsProps) {
  const { user, getAuthHeaders } = useAuth();

  const guard = useCallback(() => {
    if (!user) {
      alert("ログインしてください");
      return false;
    }
    return true;
  }, [user]);

  const like = useOptimisticToggle(`/api/posts/${postId}/like`, initialLiked, initialLikesCount, getAuthHeaders, guard);
  const dislike = useOptimisticToggle(`/api/posts/${postId}/dislike`, initialDisliked, initialDislikesCount, getAuthHeaders, guard);
  const retweet = useOptimisticToggle(`/api/posts/${postId}/retweet`, initialRetweeted, initialRetweetsCount, getAuthHeaders, guard);
  const bookmark = useOptimisticToggle(`/api/posts/${postId}/bookmark`, initialBookmarked, initialBookmarksCount, getAuthHeaders, guard, onBookmarkChange);

  // いいねとタタナイは排他（サーバー側も自動で解除するので表示も同時に合わせる）
  const handleLike = useCallback(() => {
    if (!like.on) dislike.forceOff();
    like.toggle();
  }, [like, dislike]);

  const handleDislike = useCallback(() => {
    if (!dislike.on) like.forceOff();
    dislike.toggle();
  }, [dislike, like]);

  return {
    isLiked: like.on,
    isDisliked: dislike.on,
    isRetweeted: retweet.on,
    isBookmarked: bookmark.on,
    likesCount: like.count,
    dislikesCount: dislike.count,
    retweetsCount: retweet.count,
    bookmarksCount: bookmark.count,
    // 楽観的更新にしたのでローディング待ちは無い（互換のため残す）
    isLikeLoading: false,
    isDislikeLoading: false,
    isRetweetLoading: false,
    isBookmarkLoading: false,
    handleLike,
    handleDislike,
    handleRetweet: retweet.toggle,
    handleBookmark: bookmark.toggle,
    setIsLiked: like.setOn,
    setIsDisliked: dislike.setOn,
    setIsRetweeted: retweet.setOn,
    setIsBookmarked: bookmark.setOn,
    setLikesCount: like.setCount,
    setDislikesCount: dislike.setCount,
    setRetweetsCount: retweet.setCount,
    setBookmarksCount: bookmark.setCount,
  };
}
