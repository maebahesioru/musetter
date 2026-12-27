import { ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";

import type { GET as OgpRoute } from "@/app/api/ogp/route";
import { stop } from "@/components/base";
import { getJson } from "@/lib/apiAuth";
import type { OGPData } from "@/lib/contentTypes";

const cache = new Map<string, OGPData>(),
  hide = (e: React.SyntheticEvent<HTMLImageElement>) => {
    e.currentTarget.style.display = "none";
  };

export function LinkCard({ url }: { url: string }) {
  const [ogp, setOgp] = useState(cache.get(url)),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    if (cache.has(url)) setOgp(cache.get(url));
    else
      void getJson<typeof OgpRoute>("/api/ogp?url=" + encodeURIComponent(url))
        .catch(() => null)
        .then((d) => {
          if (!d) return setFailed(true);
          cache.set(url, d);
          setOgp(d);
        });
  }, [url]);
  if (failed) return null;
  if (!ogp)
    return (
      <div className="mt-3 rounded-xl border border-border overflow-hidden animate-pulse">
        <div className="h-32 bg-secondary" />
        <div className="p-3 space-y-2">
          <div className="h-4 bg-secondary rounded w-3/4" />
          <div className="h-3 bg-secondary rounded w-1/2" />
        </div>
      </div>
    );
  const { title, description, image, favicon, siteName } = ogp;
  if (!title && !description && !image) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-3 block rounded-xl border border-border overflow-hidden hover:bg-secondary/30 transition-colors"
      onClick={stop}
    >
      {image && (
        <div className="relative h-32 sm:h-40 bg-secondary">
          <img
            src={image}
            alt={title || ""}
            className="w-full h-full object-cover"
            onError={hide}
          />
        </div>
      )}
      <div className="p-3">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
          {favicon && <img src={favicon} alt="" className="w-4 h-4 rounded" onError={hide} />}
          <span className="truncate">{siteName || new URL(url).hostname}</span>
          <ExternalLink className="w-3 h-3 flex-shrink-0" />
        </div>
        {title && (
          <h3 className="font-medium text-sm text-foreground line-clamp-2 mb-1">{title}</h3>
        )}
        {description && <p className="text-xs text-muted-foreground line-clamp-2">{description}</p>}
      </div>
    </a>
  );
}
