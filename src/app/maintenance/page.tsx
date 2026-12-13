"use client";

import { Wrench } from "lucide-react";

export default function MaintenancePage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="text-center p-8">
        <Wrench className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
        <h1 className="text-2xl font-bold mb-2">メンテナンス中</h1>
        <p className="text-muted-foreground mb-4">
          現在サイトはメンテナンス中です。<br />
          しばらくお待ちください。
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90"
        >
          再読み込み
        </button>
      </div>
    </div>
  );
}
