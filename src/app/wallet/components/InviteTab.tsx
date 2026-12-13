'use client';

import { useState, useEffect } from 'react';
import { Copy, Check, Users, Gift } from 'lucide-react';
import { useAuth } from '@/lib/context/AuthContext';
import { copyToClipboard } from '@/lib/clipboard';

export function InviteTab() {
  const { getAuthHeaders } = useAuth();
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [invitedCount, setInvitedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetchInviteCode();
  }, []);

  const fetchInviteCode = async () => {
    try {
      const res = await fetch('/api/invite', { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setInviteCode(data.inviteCode);
        setInvitedCount(data.invitedCount || 0);
      }
    } catch (error) {
      console.error('Failed to fetch invite code:', error);
    } finally {
      setLoading(false);
    }
  };

  const copyInviteLink = async () => {
    if (!inviteCode) return;
    const baseUrl = window.location.origin;
    const inviteLink = `${baseUrl}/?ref=${inviteCode}`;
    const ok = await copyToClipboard(inviteLink);
    setCopied(ok);
    if (ok) setTimeout(() => setCopied(false), 2000);
    else alert("コピーできませんでした。手動で選択してコピーしてください");
  };

  const copyInviteCode = async () => {
    if (!inviteCode) return;
    const ok = await copyToClipboard(inviteCode);
    setCopied(ok);
    if (ok) setTimeout(() => setCopied(false), 2000);
    else alert("コピーできませんでした。手動で選択してコピーしてください");
  };

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 招待ボーナス説明 */}
      <div className="bg-gradient-to-r from-yellow-500/20 to-orange-500/20 rounded-2xl p-6 border border-yellow-500/30">
        <div className="flex items-center gap-3 mb-4">
          <Gift className="h-8 w-8 text-yellow-500" />
          <div>
            <h2 className="font-bold text-lg">友達を招待して50 HMCゲット！</h2>
            <p className="text-sm text-muted-foreground">招待された友達も50 HMCもらえます</p>
          </div>
        </div>
      </div>

      {/* 招待コード */}
      <div className="bg-secondary/50 rounded-xl p-4">
        <p className="text-sm text-muted-foreground mb-2">あなたの招待コード</p>
        <div className="flex items-center gap-2">
          <div className="flex-1 bg-background rounded-lg px-4 py-3 font-mono text-xl font-bold tracking-wider text-center">
            {inviteCode || '---'}
          </div>
          <button
            type="button"
            onClick={copyInviteCode}
            className="p-3 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition"
            aria-label="コードをコピー"
          >
            {copied ? <Check className="h-5 w-5" /> : <Copy className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* 招待リンク */}
      <div className="bg-secondary/50 rounded-xl p-4">
        <p className="text-sm text-muted-foreground mb-2">招待リンク</p>
        <button
          type="button"
          onClick={copyInviteLink}
          className="w-full flex items-center justify-center gap-2 bg-yellow-500 hover:bg-yellow-600 text-black font-bold py-3 px-4 rounded-full transition"
        >
          {copied ? <Check className="h-5 w-5" /> : <Copy className="h-5 w-5" />}
          {copied ? 'コピーしました！' : '招待リンクをコピー'}
        </button>
      </div>

      {/* 招待実績 */}
      <div className="bg-secondary/50 rounded-xl p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Users className="h-6 w-6 text-muted-foreground" />
            <div>
              <p className="font-bold">招待した友達</p>
              <p className="text-sm text-muted-foreground">これまでの招待人数</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold text-yellow-500">{invitedCount}</p>
            <p className="text-sm text-muted-foreground">人</p>
          </div>
        </div>
        {invitedCount > 0 && (
          <div className="mt-3 pt-3 border-t border-border">
            <p className="text-sm text-muted-foreground">
              獲得ボーナス: <span className="text-yellow-500 font-bold">{invitedCount * 50} HMC</span>
            </p>
          </div>
        )}
      </div>

      {/* 使い方 */}
      <div className="space-y-3">
        <h3 className="font-bold">招待の流れ</h3>
        <div className="space-y-2">
          {[
            { step: 1, text: '招待リンクまたはコードを友達に共有' },
            { step: 2, text: '友達がリンクからアカウントを作成' },
            { step: 3, text: 'あなたと友達の両方に50 HMCが付与！' },
          ].map((item) => (
            <div key={item.step} className="flex items-center gap-3 p-3 bg-secondary/30 rounded-lg">
              <div className="w-8 h-8 rounded-full bg-yellow-500 text-black font-bold flex items-center justify-center text-sm">
                {item.step}
              </div>
              <p className="text-sm">{item.text}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
