import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // サーバー実装の露出を避ける
  poweredByHeader: false,
  reactCompiler: true,
  turbopack: {
    root: process.cwd(),
  },
  // 画像最適化
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60,
  },
  // 圧縮を有効化
  compress: true,
  // 実験的機能
  experimental: {
    // PPR（Partial Prerendering）を有効化
    optimizePackageImports: ["lucide-react", "date-fns", "framer-motion"],
    // proxy（旧middleware）がリクエストボディを複製する上限。既定10MBだと
    // 50MBの動画・音声がルートに届く前に切り詰められ、multipart解析に失敗する。
    proxyClientMaxBodySize: 60 * 1024 * 1024,
  },
  // 静的ファイルのキャッシュヘッダー
  async headers() {
    return [
      // 全レスポンス共通のセキュリティヘッダー
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
      {
        source: "/:all*(svg|jpg|jpeg|png|gif|ico|webp|avif)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      // Next のビルド成果物だけを immutable にする
      // （/:all*(js|css) にすると /sw.js まで1年 immutable になり、
      //   Service Worker の更新がブラウザに永久に届かなくなる）
      {
        source: "/_next/static/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      // Service Worker は常に再検証させる
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
      {
        source: "/manifest.json",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
        ],
      },
      {
        source: "/api/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, must-revalidate",
          },
        ],
      },
      // アップロード済みメディアは削除後すぐ404を返す必要があるため、
      // 共有キャッシュには保存を許すが毎回 origin に再検証させる。
      // /api/:path* の no-store より後ろに置いて上書きする。
      {
        source: "/api/uploads/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
        ],
      },
      // フォントのキャッシュ
      {
        source: "/:all*(woff|woff2|ttf|otf)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
