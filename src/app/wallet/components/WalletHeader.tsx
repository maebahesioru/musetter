'use client';

import { ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';

export function WalletHeader() {
  const router = useRouter();
  
  return (
    <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b border-border p-4">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => router.back()}
          className="p-2 hover:bg-secondary rounded-full transition-colors"
          aria-label="戻る"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold">💰 ヒカマコイン</h1>
          <p className="text-sm text-muted-foreground">ウォレット</p>
        </div>
      </div>
    </div>
  );
}
