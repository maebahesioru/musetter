"use client";

import { useState, useEffect, useCallback } from "react";
import { Shield, Loader2, LogIn, Eye, EyeOff } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { useToast } from "@/components/common/Toast";
import { AdminNav } from "./components";
import { AdminContext } from "./context";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { success, error: showError } = useToast();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [adminId, setAdminId] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  const getAdminToken = useCallback(() => {
    if (typeof window === 'undefined') return null;
    const token = localStorage.getItem('adminToken');
    if (!token) return null;
    const expiresAt = Number(localStorage.getItem('adminTokenExp'));
    // 期限切れ（または旧形式のパスワードトークン）は破棄して再ログインさせる
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      localStorage.removeItem('adminToken');
      localStorage.removeItem('adminTokenExp');
      return null;
    }
    return token;
  }, []);

  useEffect(() => {
    const token = getAdminToken();
    if (token) setIsAuthenticated(true);
    setLoading(false);
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: adminId, password: adminPassword }),
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.token === 'string' && typeof data?.expiresAt === 'number') {
          localStorage.setItem('adminToken', data.token);
          localStorage.setItem('adminTokenExp', String(data.expiresAt));
          setIsAuthenticated(true);
          success('管理者としてログインしました');
        } else {
          showError('ログインに失敗しました');
        }
      } else if (res.status === 429) {
        showError('試行回数が多すぎます。しばらく待ってから再試行してください。');
      } else {
        showError('IDまたはパスワードが正しくありません');
      }
    } catch {
      showError('ログインに失敗しました');
    } finally {
      setAuthLoading(false);
    }
  };


  const handleLogout = () => {
    localStorage.removeItem('adminToken');
    localStorage.removeItem('adminTokenExp');
    setIsAuthenticated(false);
    setAdminId("");
    setAdminPassword("");
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="w-full max-w-md p-8 bg-card rounded-xl border border-border shadow-lg">
          <div className="flex items-center justify-center gap-3 mb-6">
            <Shield className="h-8 w-8 text-primary" />
            <h1 className="text-2xl font-bold">管理者ログイン</h1>
          </div>
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-2">管理者ID</label>
              <input
                type="text"
                value={adminId}
                onChange={(e) => setAdminId(e.target.value)}
                className="w-full px-4 py-3 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder="管理者IDを入力"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">パスワード</label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full px-4 py-3 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary pr-12"
                  placeholder="パスワードを入力"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {authLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <LogIn className="h-5 w-5" />}
              ログイン
            </button>
          </form>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            この画面は管理者専用です
          </p>
        </div>
      </div>
    );
  }

  return (
    <AdminContext.Provider value={{ getAdminToken, handleLogout, isReady: true }}>
      <div className="container mx-auto flex min-h-screen max-w-7xl">
        <Sidebar />
        <main className="flex-1 min-w-0 border-x border-border min-h-screen flex">
          <div className="flex-1 min-w-0">
            <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
              <div className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-4">
                  <Shield className="h-6 w-6 text-primary" />
                  <h1 className="text-xl font-bold">管理者ダッシュボード</h1>
                </div>
                <button onClick={handleLogout} className="text-sm text-muted-foreground hover:text-foreground">
                  ログアウト
                </button>
              </div>
            </div>
            {children}
          </div>
          <AdminNav />
        </main>
      </div>
    </AdminContext.Provider>
  );
}
