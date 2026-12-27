import { ChevronLeft, ChevronRight, Film, ImageOff, X } from "lucide-react";
import { useState } from "react";

import { keyed, stop } from "@/components/base";
import { getProxiedImageUrl } from "@/lib/utils/imageProxy";

const altTexts = (raw?: string | null): Record<string, string> => {
  const text = raw?.trim(),
    whole: Record<string, string> = text ? { 0: text } : {};
  try {
    const x: unknown = JSON.parse(text ?? ""),
      out: Record<string, string> = {};
    if (typeof x === "string") return x.trim() ? { 0: x.trim() } : {};
    if (!x || typeof x !== "object") return whole;
    for (const [k, v] of Object.entries(x))
      if (Number.isInteger(+k) && +k >= 0 && typeof v === "string" && v.trim()) out[+k] = v.trim();
    return Array.isArray(x) || Object.keys(out).length ? out : whole;
  } catch {
    return whole;
  }
};
const ROUND = "p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors z-10";

export function MediaDisplay({ url, alt }: { url: string; alt?: string | null | undefined }) {
  const alts = altTexts(alt),
    [open, setOpen] = useState(false),
    [at, setAt] = useState(0),
    [failed, setFailed] = useState<string[]>([]),
    urls = url
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean)
      .map(getProxiedImageUrl),
    n = urls.length,
    one = n === 1;
  if (!n) return null;
  const files = keyed(urls, String),
    items = files.map(([key, u], i) => {
      const span = n === 3 && !i ? "row-span-2" : "",
        stream = /\.m3u8(\?|$)/i.test(u),
        Icon = stream ? Film : ImageOff,
        label = stream ? "動画（この形式は再生できません）" : "画像を読み込めませんでした";
      if (/\.(mp4|webm|mov|avi)(\?|$)/i.test(u))
        return (
          <video
            key={key}
            src={u}
            controls
            className={
              one
                ? "block aspect-video w-full max-w-full rounded-2xl border border-border bg-black"
                : "w-full h-full object-cover " + span
            }
            onClick={stop}
          />
        );
      if (one && !stream && /\.(mp3|wav|ogg)$/i.test(u))
        return <audio key={key} src={u} controls className="w-full" onClick={stop} />;
      if (stream || failed.includes(u))
        return (
          <div
            key={key}
            className={
              one
                ? `flex aspect-video w-full max-w-full ${stream ? "cursor-pointer " : ""}items-center justify-center gap-2 rounded-2xl border border-border bg-secondary/40 text-xs text-muted-foreground`
                : "flex aspect-video items-center justify-center gap-1 rounded-lg bg-secondary/40 text-[11px] text-muted-foreground " +
                  span
            }
            onClick={one ? stop : undefined}
            role="img"
            aria-label={label}
          >
            <Icon className={one ? "h-5 w-5" : "h-4 w-4"} />
            <span>{one ? label : stream ? "動画" : "画像なし"}</span>
          </div>
        );
      return (
        <img
          key={key}
          src={u}
          alt={alts[i] || (one ? "投稿画像" : `投稿画像 ${i + 1}`)}
          loading="lazy"
          onError={() => setFailed((all) => [...all, u])}
          className={
            one
              ? "block min-h-40 w-full max-w-full rounded-2xl border border-border bg-secondary/30 object-contain cursor-pointer hover:opacity-90 transition-opacity"
              : "w-full object-cover cursor-pointer hover:opacity-90 transition-opacity " +
                (span
                  ? "row-span-2 h-full"
                  : ({ 2: "h-48", 3: "h-24", 4: "h-36" }[n] ?? "aspect-square"))
          }
          onClick={(e) => {
            stop(e);
            setAt(i);
            setOpen(true);
          }}
        />
      );
    }),
    close = (e: React.MouseEvent) => {
      stop(e);
      setOpen(false);
    },
    go = (i: number) => (e: React.MouseEvent) => {
      stop(e);
      setAt((i + n) % n);
    };
  return (
    <>
      {one ? (
        items
      ) : (
        <div
          className={`grid gap-0.5 rounded-2xl overflow-hidden border border-border ${n > 4 ? "grid-cols-4" : "grid-cols-2"}`}
        >
          {items}
        </div>
      )}
      {open && (
        <div
          className="fixed inset-0 z-[200] bg-black/90 flex items-center justify-center"
          onClick={close}
        >
          <button
            type="button"
            onClick={close}
            className={"absolute top-4 left-4 " + ROUND}
            aria-label="閉じる"
          >
            <X className="h-6 w-6" />
          </button>
          {!one && (
            <>
              <button
                type="button"
                onClick={go(at - 1)}
                className={"absolute left-4 top-1/2 -translate-y-1/2 " + ROUND}
                aria-label="前の画像"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={go(at + 1)}
                className={"absolute right-4 top-1/2 -translate-y-1/2 " + ROUND}
                aria-label="次の画像"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </>
          )}
          <img
            src={urls[at]}
            alt={alts[at] || `投稿画像 ${at + 1}`}
            className="max-w-[90vw] max-h-[90vh] object-contain"
            onClick={stop}
          />
          {!one && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2">
              {files.map(([key], i) => (
                <button
                  key={key}
                  type="button"
                  onClick={go(i)}
                  className={
                    "w-2 h-2 rounded-full transition-colors " +
                    (i === at ? "bg-white" : "bg-white/50")
                  }
                  aria-label={`画像 ${i + 1}`}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
