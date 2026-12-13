"use client";

import { useState, useEffect } from "react";
import { ExternalLink } from "lucide-react";

interface OGPData {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
  favicon: string | null;
}

interface LinkCardProps {
  url: string;
}

// クライアント側キャッシュ
const clientCache = new Map<string, OGPData>();

export function LinkCard({ url }: LinkCardProps) {
  const [ogp, setOgp] = useState<OGPData | null>(clientCache.get(url) || null);
  const [loading, setLoading] = useState(!clientCache.has(url));
  const [error, setError] = useState(false);

  useEffect(() => {
    if (clientCache.has(url)) {
      setOgp(clientCache.get(url)!);
      setLoading(false);
      return;
    }

    const fetchOgp = async () => {
      try {
        const res = await fetch(`/api/ogp?url=${encodeURIComponent(url)}`);
        if (res.ok) {
          const data = await res.json();
          clientCache.set(url, data);
          setOgp(data);
        } else {
          setError(true);
        }
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    };

    fetchOgp();
  }, [url]);

  if (loading) {
    return (
      <div className="mt-3 rounded-xl border border-border overflow-hidden animate-pulse">
        <div className="h-32 bg-secondary" />
        <div className="p-3 space-y-2">
          <div className="h-4 bg-secondary rounded w-3/4" />
          <div className="h-3 bg-secondary rounded w-1/2" />
        </div>
      </div>
    );
  }

  if (error || !ogp || (!ogp.title && !ogp.description && !ogp.image)) {
    return null; // エラー時やデータがない場合は表示しない
  }

  const hostname = new URL(url).hostname;

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-3 block rounded-xl border border-border overflow-hidden hover:bg-secondary/30 transition-colors"
      onClick={(e) => e.stopPropagation()}
    >
      {ogp.image && (
        <div className="relative h-32 sm:h-40 bg-secondary">
          <img
            src={ogp.image}
            alt={ogp.title || ""}
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        </div>
      )}
      <div className="p-3">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
          {ogp.favicon && (
            <img
              src={ogp.favicon}
              alt=""
              className="w-4 h-4 rounded"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          )}
          <span className="truncate">{ogp.siteName || hostname}</span>
          <ExternalLink className="w-3 h-3 flex-shrink-0" />
        </div>
        {ogp.title && (
          <h3 className="font-medium text-sm text-foreground line-clamp-2 mb-1">
            {ogp.title}
          </h3>
        )}
        {ogp.description && (
          <p className="text-xs text-muted-foreground line-clamp-2">
            {ogp.description}
          </p>
        )}
      </div>
    </a>
  );
}
