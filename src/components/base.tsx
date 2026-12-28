"use client";

import { ArrowLeft, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const CHECK =
  "M22.5 12.5c0-1.58-.875-2.95-2.148-3.6.154-.435.238-.905.238-1.4 0-2.21-1.71-3.998-3.818-3.998-.47 0-.92.084-1.336.25C14.818 2.415 13.51 1.5 12 1.5s-2.816.917-3.437 2.25c-.415-.165-.866-.25-1.336-.25-2.11 0-3.818 1.79-3.818 4 0 .495.083.965.238 1.4-1.272.65-2.147 2.018-2.147 3.6 0 1.495.782 2.798 1.942 3.486-.02.17-.032.34-.032.514 0 2.21 1.708 4 3.818 4 .47 0 .92-.086 1.335-.25.62 1.334 1.926 2.25 3.437 2.25 1.512 0 2.818-.916 3.437-2.25.415.163.865.248 1.336.248 2.11 0 3.818-1.79 3.818-4 0-.174-.012-.344-.033-.513 1.158-.687 1.943-1.99 1.943-3.484zm-6.616-3.334l-4.334 6.5c-.145.217-.382.334-.625.334-.143 0-.288-.04-.416-.126l-.115-.094-2.415-2.415c-.293-.293-.293-.768 0-1.06s.768-.294 1.06 0l1.77 1.767 3.825-5.74c.23-.345.696-.436 1.04-.207.346.23.44.696.21 1.04z";
export const ITEM =
  "flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]";
export const NOTE = "p-8 text-center text-muted-foreground";
export const stop = (e: { stopPropagation(): void }) => e.stopPropagation();
export const keyed = <T,>(items: readonly T[], keyOf: (x: T) => unknown) => {
  const seen = new Map<unknown, number>();
  return items.map((x) => {
    const id = keyOf(x),
      n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    return [`${id}#${n}`, x] as const;
  });
};

export const Avatar = ({
  src,
  alt = "",
  c = "h-10 w-10 rounded-full object-cover",
  go,
}: {
  src?: string | null;
  alt?: string;
  c?: string;
  go?: string;
}) => {
  const router = useRouter();
  return (
    <img
      src={src || "/default-avatar-v3.png"}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={c}
      onClick={
        go
          ? (e) => {
              stop(e);
              router.push(go);
            }
          : undefined
      }
    />
  );
};
export const useOutside = (open: boolean, setOpen: (open: boolean) => void) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, [open, setOpen]);
  return ref;
};
export const Back = ({
  c = "rounded-full p-2 hover:bg-secondary transition-colors",
  label = "戻る",
  icon = "h-5 w-5",
}) => {
  const router = useRouter();
  return (
    <button type="button" onClick={() => router.back()} className={c} aria-label={label}>
      <ArrowLeft className={icon} />
    </button>
  );
};
export const Spinner = () => (
  <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
);
export const Dialog = ({
  onClose,
  label,
  gap,
  title,
  note,
  children,
}: Record<"label" | "gap" | "title" | "note", string> & {
  onClose: () => void;
  children: ReactNode;
}) => {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
        if (e.key === "Escape") onClose();
      },
      { style } = document.body,
      { overflow } = style;
    document.addEventListener("keydown", key);
    style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      style.overflow = overflow;
    };
  }, [onClose]);
  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-start justify-center overflow-y-auto bg-black/70 p-2 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={onClose}
    >
      <div
        className="box-border max-h-[calc(100dvh-1rem)] w-full min-w-0 max-w-[min(36rem,calc(100vw-1rem))] overflow-y-auto rounded-2xl border border-border bg-background text-foreground"
        onClick={stop}
      >
        <div className="flex items-center justify-between border-b border-border p-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 hover:bg-secondary/60"
            aria-label="閉じる"
          >
            <X className="h-5 w-5" />
          </button>
          <img src="/logo.png" alt="Logo" className="h-6 w-auto" />
          <div className="w-9" />
        </div>
        <div className={gap + " p-4 md:p-8"}>
          <div>
            <h2 className="mb-1 text-xl font-bold md:text-3xl">{title}</h2>
            <p className="text-xs leading-relaxed text-muted-foreground md:text-sm">{note}</p>
          </div>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
};
