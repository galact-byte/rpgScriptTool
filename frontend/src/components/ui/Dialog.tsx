import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, type PropsWithChildren, type ReactNode } from "react";
import { Button } from "./Button";

export function Dialog({
  open,
  onClose,
  title,
  children,
  wide,
  full,
  footer,
  bodyClassName,
}: PropsWithChildren<{
  open: boolean;
  onClose: () => void;
  title: string;
  wide?: boolean;
  /** 接近全屏，事件编辑器使用 */
  full?: boolean;
  footer?: ReactNode;
  bodyClassName?: string;
}>) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.repeat || event.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return;
      const panels = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (!panel.current || panels[panels.length - 1] !== panel.current) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
          <motion.div
            className="absolute inset-0 bg-overlay backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={cn(
              "relative z-10 flex w-full flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-card text-card-foreground",
              full
                ? "h-[min(95vh,980px)] max-w-[96vw]"
                : wide
                  ? "max-h-[90vh] max-w-5xl"
                  : "max-h-[90vh] max-w-lg"
            )}
            style={{ boxShadow: "var(--shadow-float)" }}
            initial={{ opacity: 0, y: 12, scale: 0.975 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.975 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-border bg-[var(--card-elevated)] px-5 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="h-2 w-2 shrink-0 rounded-full bg-primary shadow-[0_0_8px_var(--primary)]" />
                <h2 className="truncate text-[15px] font-semibold tracking-tight text-foreground">
                  {title}
                </h2>
              </div>
              <Button variant="ghost" size="sm" onClick={onClose} aria-label="关闭" className="h-7 w-7 p-0">
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div
              className={cn(
                "min-h-0 flex-1 overflow-auto p-5 text-foreground",
                full && "overflow-hidden p-0",
                bodyClassName
              )}
            >
              {children}
            </div>
            {footer && (
              <div className="shrink-0 border-t border-border bg-[var(--bg-subtle)] px-5 py-3">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
