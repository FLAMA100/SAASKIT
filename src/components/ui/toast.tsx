"use client";

import { cn } from "@/lib/utils";
import { useCallback, useEffect, useState } from "react";

type ToastVariant = "success" | "error" | "info";

interface Toast {
  id: number;
  message: string;
  variant: ToastVariant;
}

let listeners: Array<(toasts: Toast[]) => void> = [];
let toasts: Toast[] = [];
let nextId = 0;

function emit() {
  for (const listener of listeners) listener(toasts);
}

export function toast(message: string, variant: ToastVariant = "info") {
  const id = ++nextId;
  toasts = [...toasts, { id, message, variant }];
  emit();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    emit();
  }, 4000);
}

toast.success = (message: string) => toast(message, "success");
toast.error = (message: string) => toast(message, "error");

export function ToastViewport() {
  const [list, setList] = useState<Toast[]>([]);

  useEffect(() => {
    listeners.push(setList);
    return () => {
      listeners = listeners.filter((l) => l !== setList);
    };
  }, []);

  const dismiss = useCallback((id: number) => {
    toasts = toasts.filter((t) => t.id !== id);
    emit();
  }, []);

  return (
    <output
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none"
    >
      {list.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => dismiss(t.id)}
          className={cn(
            "pointer-events-auto rounded-lg border px-4 py-3 text-sm shadow-lg backdrop-blur-md animate-fade-up text-left",
            t.variant === "success" && "bg-success/10 border-success/30 text-success-foreground",
            t.variant === "error" && "bg-destructive/10 border-destructive/30 text-destructive",
            t.variant === "info" && "bg-card border-border text-foreground",
          )}
        >
          {t.message}
        </button>
      ))}
    </output>
  );
}
