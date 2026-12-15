"use client";

import { useState } from "react";
import { X, ChevronLeft, ChevronRight, Film, ImageOff } from "lucide-react";
import { getProxiedImageUrl } from "@/lib/utils/imageProxy";

interface MediaDisplayProps {
  url: string;
  className?: string;
  /** 投稿者が付けた代替テキスト（JSON: {"0":"...","1":"..."}） */
  altTexts?: string | null;
}

// image_alt は UI 経路では {"0":"alt","1":"alt"} 形式の JSON 文字列、
// AI 経路ではプレーンテキストで保存される。プレーンテキストは1枚目のALTとして扱い、
// 既定文言（「投稿画像」）に化けないようにする。
function parseAltTexts(raw?: string | null): Record<number, string> {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "string") return parsed.trim() ? { 0: parsed.trim() } : {};
    if (Array.isArray(parsed)) {
      const out: Record<number, string> = {};
      parsed.forEach((value, index) => {
        if (typeof value === "string" && value.trim()) out[index] = value.trim();
      });
      return out;
    }
    if (!parsed || typeof parsed !== "object") return { 0: raw.trim() };
    const out: Record<number, string> = {};
    Object.entries(parsed as Record<string, unknown>).forEach(([key, value]) => {
      const index = Number(key);
      if (Number.isInteger(index) && index >= 0 && typeof value === "string" && value.trim()) {
        out[index] = value.trim();
      }
    });
    return Object.keys(out).length ? out : { 0: raw.trim() };
  } catch {
    // JSON でない = AI が付けたプレーンテキストALT
    return { 0: raw.trim() };
  }
}

export function MediaDisplay({ url, className = "", altTexts }: MediaDisplayProps) {
  const alts = parseAltTexts(altTexts);
  const [showModal, setShowModal] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  // 外部CDNの画像は失効することがあるため、読み込み失敗をURL単位で記録してプレースホルダに差し替える
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const markFailed = (u: string) =>
    setFailedUrls((prev) => (prev[u] ? prev : { ...prev, [u]: true }));

  if (!url) return null;

  // カンマ区切りで複数URLをサポート（ローカルと外部URLの両方を許可）
  const urls = url.split(",").map(u => u.trim()).filter(u => u.length > 0);
  if (urls.length === 0) return null;
  
  // 外部URLはプロキシ経由に変換
  const processedUrls = urls.map(u => {
    if (u.startsWith("/uploads/") || u.startsWith("/") || u.startsWith("data:") || u.startsWith("blob:")) {
      return u;
    }
    return getProxiedImageUrl(u);
  });

  const isVideo = (u: string) => u.match(/\.(mp4|webm|mov|avi)(\?|$)/i);
  const isStream = (u: string) => /\.m3u8(\?|$)/i.test(u);
  const isAudio = (u: string) => u.match(/\.(mp3|wav|ogg)$/i);

  // 単一メディアの場合
  if (processedUrls.length === 1) {
    const singleUrl = processedUrls[0];
    if (isVideo(singleUrl)) {
      return (
        <video
          src={singleUrl}
          controls
          className={`block aspect-video w-full max-w-full rounded-2xl border border-border bg-black ${className}`}
          onClick={(e) => e.stopPropagation()}
        />
      );
    }

    if (isStream(singleUrl)) {
      return (
        <div
          className={"flex aspect-video w-full max-w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-border bg-secondary/40 text-xs text-muted-foreground " + className}
          onClick={(e) => e.stopPropagation()}
          role="img"
          aria-label="動画（この形式は再生できません）"
        >
          <Film className="h-5 w-5" />
          <span>動画（この形式は再生できません）</span>
        </div>
      );
    }

    if (isAudio(singleUrl)) {
      return (
        <audio
          src={singleUrl}
          controls
          className={`w-full ${className}`}
          onClick={(e) => e.stopPropagation()}
        />
      );
    }

    if (failedUrls[singleUrl]) {
      return (
        <div
          className={"flex aspect-video w-full max-w-full items-center justify-center gap-2 rounded-2xl border border-border bg-secondary/40 text-xs text-muted-foreground " + className}
          onClick={(e) => e.stopPropagation()}
          role="img"
          aria-label="画像を読み込めませんでした"
        >
          <ImageOff className="h-5 w-5" />
          <span>画像を読み込めませんでした</span>
        </div>
      );
    }

    return (
      <>
        <img
          src={singleUrl}
          alt={alts[0] || "投稿画像"}
          loading="lazy"
          onError={() => markFailed(singleUrl)}
          className={`block min-h-40 w-full max-w-full rounded-2xl border border-border bg-secondary/30 object-contain cursor-pointer hover:opacity-90 transition-opacity ${className}`}
          onClick={(e) => {
            e.stopPropagation();
            setShowModal(true);
          }}
        />
        {showModal && (
          <ImageModal
            urls={processedUrls}
            currentIndex={0}
            onClose={() => setShowModal(false)}
            onIndexChange={() => {}}
            alts={alts}
          />
        )}
      </>
    );
  }

  // 複数画像の場合（特典で最大8枚まで来るため全枚数を表示する。5枚以上は4列）
  const gridClass = processedUrls.length > 4 ? "grid-cols-4" : "grid-cols-2";

  return (
    <>
      <div className={`grid gap-0.5 rounded-2xl overflow-hidden border border-border ${gridClass} ${className}`}>
        {processedUrls.map((mediaUrl, index) => {
          if (isVideo(mediaUrl)) {
            return (
              <video
                key={index}
                src={mediaUrl}
                controls
                className={`w-full h-full object-cover ${urls.length === 3 && index === 0 ? "row-span-2" : ""}`}
                onClick={(e) => e.stopPropagation()}
              />
            );
          }
          if (isStream(mediaUrl)) {
            return (
              <div
                key={index}
                className={"flex aspect-video items-center justify-center gap-1 rounded-lg bg-secondary/40 text-[11px] text-muted-foreground " + (urls.length === 3 && index === 0 ? "row-span-2" : "")}
                role="img"
                aria-label="動画（この形式は再生できません）"
              >
                <Film className="h-4 w-4" />
                <span>動画</span>
              </div>
            );
          }
          if (failedUrls[mediaUrl]) {
            return (
              <div
                key={index}
                className={"flex aspect-video items-center justify-center gap-1 rounded-lg bg-secondary/40 text-[11px] text-muted-foreground " + (urls.length === 3 && index === 0 ? "row-span-2" : "")}
                role="img"
                aria-label="画像を読み込めませんでした"
              >
                <ImageOff className="h-4 w-4" />
                <span>画像なし</span>
              </div>
            );
          }
          return (
            <img
              key={index}
              src={mediaUrl}
              onError={() => markFailed(mediaUrl)}
              alt={alts[index] || `投稿画像 ${index + 1}`}
              loading="lazy"
              className={`w-full object-cover cursor-pointer hover:opacity-90 transition-opacity ${
                processedUrls.length === 1 ? "max-h-96" : 
                processedUrls.length === 2 ? "h-48" : 
                processedUrls.length === 3 && index === 0 ? "row-span-2 h-full" : 
                processedUrls.length === 3 ? "h-24" :
                processedUrls.length > 4 ? "aspect-square" : "h-36"
              }`}
              onClick={(e) => {
                e.stopPropagation();
                setCurrentIndex(index);
                setShowModal(true);
              }}
            />
          );
        })}
      </div>
      {showModal && (
        <ImageModal
          urls={processedUrls}
          currentIndex={currentIndex}
          onClose={() => setShowModal(false)}
          onIndexChange={setCurrentIndex}
          alts={alts}
        />
      )}
    </>
  );
}

function ImageModal({
  urls,
  currentIndex,
  onClose,
  onIndexChange,
  alts = {},
}: {
  urls: string[];
  currentIndex: number;
  onClose: () => void;
  onIndexChange: (index: number) => void;
  alts?: Record<number, string>;
}) {
  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    onIndexChange(currentIndex > 0 ? currentIndex - 1 : urls.length - 1);
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    onIndexChange(currentIndex < urls.length - 1 ? currentIndex + 1 : 0);
  };

  return (
    <div
      className="fixed inset-0 z-[200] bg-black/90 flex items-center justify-center"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="absolute top-4 left-4 p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors z-10"
        aria-label="閉じる"
      >
        <X className="h-6 w-6" />
      </button>

      {urls.length > 1 && (
        <>
          <button
            type="button"
            onClick={handlePrev}
            className="absolute left-4 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors z-10"
            aria-label="前の画像"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            className="absolute right-4 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors z-10"
            aria-label="次の画像"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </>
      )}

      <img
        src={urls[currentIndex]}
        alt={alts[currentIndex] || `投稿画像 ${currentIndex + 1}`}
        className="max-w-[90vw] max-h-[90vh] object-contain"
        onClick={(e) => e.stopPropagation()}
      />

      {urls.length > 1 && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2">
          {urls.map((_, index) => (
            <button
              key={index}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onIndexChange(index);
              }}
              className={`w-2 h-2 rounded-full transition-colors ${
                index === currentIndex ? "bg-white" : "bg-white/50"
              }`}
              aria-label={`画像 ${index + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
