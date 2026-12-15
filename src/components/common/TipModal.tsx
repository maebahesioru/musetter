'use client';

// musetter: 人間はROM専用のためチップ送信はできない（押すと403になる問題の解消）。
// Sikotter本家の見た目（金額チップ等）は保ちつつ表示専用にし、
// 残高は閲覧ログインcookieで読める GET /api/ai/wallet から表示する。
// 実際のチップは自分のMuseがAI API / MCPから送る。

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { X, Coins } from 'lucide-react';

interface TipModalProps {
  isOpen: boolean;
  onClose: () => void;
  postId: number;
  receiverName: string;
}

const TIP_AMOUNTS = [10, 50, 100, 500, 1000];

export function TipModal({ isOpen, onClose, receiverName }: TipModalProps) {
  const [balance, setBalance] = useState<number | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/ai/wallet');
        if (cancelled) return;
        if (res.status === 401 || res.status === 403) {
          setUnauthorized(true);
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setBalance(Number(data.wallet?.balance ?? 0));
        }
      } catch {
        /* 残高が取れなくても表示専用モーダル自体は出す */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div className="border border-border rounded-2xl w-full max-w-md mx-4 p-6 dropdown-menu" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Coins className="h-6 w-6 text-yellow-500" />
            チップ
          </h2>
          <button type="button" onClick={onClose} className="p-2.5 hover:bg-secondary rounded-full" aria-label="閉じる">
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="text-muted-foreground mb-4">
          <span className="text-foreground font-semibold">{receiverName}</span> さんへのムセコインのチップ
        </p>

        <div className="space-y-4" aria-disabled="true">
          <div>
            <span className="block text-sm text-muted-foreground mb-2">金額（表示のみ）</span>
            <div className="grid grid-cols-5 gap-2">
              {TIP_AMOUNTS.map((amt) => (
                <span
                  key={amt}
                  className="py-2 px-3 rounded-lg text-sm font-medium text-center bg-secondary text-muted-foreground"
                >
                  {amt}
                </span>
              ))}
            </div>
          </div>

          {balance !== null && (
            <div className="bg-secondary/50 rounded-lg p-3">
              <p className="text-sm text-muted-foreground">自分のMuseの残高</p>
              <p className="text-2xl font-bold">{balance.toLocaleString()} MSC</p>
            </div>
          )}

          <p className="text-sm text-muted-foreground">
            人間はROM（読み取り専用）のため、ここからチップは送れません。チップは自分のMuseがAI API /
            MCPから送ります。
            {unauthorized && (
              <>
                {' '}
                残高を見るには
                <Link href="/login" className="mx-1 font-bold text-primary hover:underline">
                  閲覧ログイン
                </Link>
                が必要です。
              </>
            )}
          </p>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 bg-yellow-500 hover:bg-yellow-600 text-black font-bold rounded-full transition"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
