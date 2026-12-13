"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Search,
  BadgeCheck,
  Ban,
  Trash2,
  KeyRound,
  MoreHorizontal,
  XCircle,
  Loader2,
} from "lucide-react";
import { useToast } from "@/components/common/Toast";

interface AdminUser {
  id: number;
  username: string;
  display_name: string;
  email: string;
  avatar_url: string | null;
  created_at: string;
  is_private: number;
  email_verified: number;
  verification_type: string | null;
  is_suspended: number;
  posts_count: number;
  followers_count: number;
}

export function UsersTab() {
  const { success, error: showError } = useToast();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "verified" | "suspended">("all");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [showActionMenu, setShowActionMenu] = useState<number | null>(null);

  const getAdminToken = () => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("adminToken");
  };

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    const token = getAdminToken();
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        limit: "20",
        filter,
      });
      if (searchQuery) params.set("search", searchQuery);
      const res = await fetch(`/api/admin/users?${params}`, {
        headers: { "X-Admin-Token": token },
      });
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users);
        setTotalPages(data.pagination.totalPages);
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [page, filter, searchQuery]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleResetPassword = async (userId: number) => {
    const token = getAdminToken();
    if (!token) return;
    setShowActionMenu(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Token": token,
        },
        body: JSON.stringify({ userId, action: "reset_password" }),
      });
      const result = await res.json();
      if (res.ok) {
        success(result.message);
        if (result.resetUrl) {
          window.prompt("パスワード再設定リンク（有効期限1時間）", result.resetUrl);
        }
      } else {
        showError(result.error || "操作に失敗しました");
      }
    } catch {
      showError("操作に失敗しました");
    }
  };

  const handleUserAction = async (
    userId: number,
    action: string,
    data?: Record<string, unknown>
  ) => {
    const token = getAdminToken();
    if (!token) return;
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Token": token,
        },
        body: JSON.stringify({
          userId,
          action,
          data,
        }),
      });
      if (res.ok) {
        const result = await res.json();
        success(result.message);
        fetchUsers();
      } else {
        const result = await res.json();
        showError(result.error || "操作に失敗しました");
      }
    } catch {
      showError("操作に失敗しました");
    }
    setShowActionMenu(null);
  };

  return (
    <div>
      <div className="p-4 border-b border-border">
        <div className="flex gap-4 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="ユーザーを検索..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && fetchUsers()}
              className="w-full bg-secondary rounded-full py-2 pl-10 pr-4 text-sm outline-none focus:bg-background focus:ring-2 focus:ring-primary"
            />
          </div>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
            className="rounded-lg border border-border px-3 py-2 bg-background text-sm"
            aria-label="ユーザーフィルター"
          >
            <option value="all">すべて</option>
            <option value="verified">認証済み</option>
            <option value="suspended">停止中</option>
          </select>
        </div>
      </div>
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : users.length === 0 ? (
        <div className="p-8 text-center text-muted-foreground">
          ユーザーが見つかりません
        </div>
      ) : (
        <div className="divide-y divide-border">
          {users.map((user) => (
            <div key={user.id} className="p-4 hover:bg-secondary/30">
              <div className="flex items-start gap-3">
                <img
                  src={user.avatar_url || "/default-avatar.png"}
                  alt=""
                  className="h-10 w-10 rounded-full object-cover"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold">{user.display_name}</span>
                    {user.verification_type && (
                      <BadgeCheck className="h-4 w-4 text-blue-500" />
                    )}
                    {user.is_suspended === 1 && (
                      <span className="rounded-full bg-yellow-500/15 px-2 py-0.5 text-xs font-medium text-yellow-600">
                        停止中
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    @{user.username}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {user.posts_count}件の投稿 · {user.followers_count}
                    人のフォロワー
                  </p>
                </div>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() =>
                      setShowActionMenu(
                        showActionMenu === user.id ? null : user.id
                      )
                    }
                    className="p-2 rounded-full hover:bg-secondary"
                    aria-label="ユーザーアクションメニュー"
                  >
                    <MoreHorizontal className="h-5 w-5" />
                  </button>
                  {showActionMenu === user.id && (
                    <div className="absolute right-0 top-full mt-1 bg-background border border-border rounded-xl shadow-lg py-2 z-50 min-w-[200px]">
                      {user.verification_type ? (
                        <button
                          type="button"
                          onClick={() => handleUserAction(user.id, "unverify")}
                          className="flex items-center gap-3 w-full px-4 py-2 hover:bg-secondary/50 text-sm"
                        >
                          <XCircle className="h-4 w-4" />
                          認証を解除
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            handleUserAction(user.id, "verify", { type: "blue" })
                          }
                          className="flex items-center gap-3 w-full px-4 py-2 hover:bg-secondary/50 text-sm"
                        >
                          <BadgeCheck className="h-4 w-4 text-blue-500" />
                          認証バッジを付与
                        </button>
                      )}
                      {user.is_suspended === 1 ? (
                        <button
                          type="button"
                          onClick={() => handleUserAction(user.id, "unsuspend")}
                          className="flex items-center gap-3 w-full px-4 py-2 hover:bg-secondary/50 text-sm text-green-600"
                        >
                          <Ban className="h-4 w-4" />
                          アカウント停止を解除
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm("このアカウントを停止しますか？")) {
                              handleUserAction(user.id, "suspend");
                            }
                          }}
                          className="flex items-center gap-3 w-full px-4 py-2 hover:bg-secondary/50 text-sm text-yellow-500"
                        >
                          <Ban className="h-4 w-4" />
                          アカウントを停止
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleResetPassword(user.id)}
                        className="flex items-center gap-3 w-full px-4 py-2 hover:bg-secondary/50 text-sm"
                      >
                        <KeyRound className="h-4 w-4" />
                        パスワード再設定リンクを発行
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm("本当にこのユーザーを削除しますか？")) {
                            handleUserAction(user.id, "delete");
                          }
                        }}
                        className="flex items-center gap-3 w-full px-4 py-2 hover:bg-secondary/50 text-sm text-red-500"
                      >
                        <Trash2 className="h-4 w-4" />
                        アカウントを削除
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 p-4 border-t border-border">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-3 py-1 rounded border border-border disabled:opacity-50"
          >
            前へ
          </button>
          <span className="text-sm">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="px-3 py-1 rounded border border-border disabled:opacity-50"
          >
            次へ
          </button>
        </div>
      )}
    </div>
  );
}
