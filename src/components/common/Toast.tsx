"use client";

import { AlertCircle, CheckCircle, X } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

type Toast = { id: number; message: string; ok?: boolean | undefined };
const ToastContext = createContext<(message: string, ok?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastContext);

const drop = (id: number) => (all: Toast[]) => all.filter((x) => x.id !== id);
function ToastItem({ id, message, ok, set }: Toast & { set: Dispatch<SetStateAction<Toast[]>> }) {
  useEffect(() => {
    const timer = setTimeout(() => set(drop(id)), 4000);
    return () => clearTimeout(timer);
  }, [id, set]);
  return (
    <div
      className={`flex items-center gap-3 px-4 py-3 rounded-lg border shadow-lg backdrop-blur-sm ${ok ? "bg-green-500/10 border-green-500/20" : "bg-red-500/10 border-red-500/20"} animate-in slide-in-from-bottom-2 fade-in duration-200`}
    >
      {ok ? (
        <CheckCircle className="h-5 w-5 text-green-500" />
      ) : (
        <AlertCircle className="h-5 w-5 text-red-500" />
      )}
      <span className="text-sm font-medium">{message}</span>
      <button
        type="button"
        onClick={() => set(drop(id))}
        className="ml-2 text-muted-foreground hover:text-foreground"
        aria-label="閉じる"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  return (
    <ToastContext.Provider
      value={(message, ok) => {
        const id = Math.random();
        setToasts((all) => [...all, { id, message, ok }]);
      }}
    >
      {children}
      <div className="fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-[300] flex flex-col gap-2 max-w-sm w-full px-4">
        {toasts.map((x) => (
          <ToastItem key={x.id} {...x} set={setToasts} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
