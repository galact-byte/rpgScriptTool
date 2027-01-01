import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, type PropsWithChildren, type ReactNode } from "react";
import { createPortal } from "react-dom";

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

  const content = (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-5">
          <motion.div
            className="absolute inset-0 bg-overlay backdrop-blur-[4px]"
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
              "relative z-10 flex w-full flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground",
              full
                ? "h-[min(96vh,980px)] max-w-[96vw]"
                : wide
                  ? "max-h-[90vh] max-w-5xl"
                  : "max-h-[90vh] max-w-[500px]"
            )}
            style={{ boxShadow: "var(--shadow-float)" }}
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-muted/35 px-5 py-3.5">
              <h2 className="truncate text-[15px] font-semibold tracking-tight text-foreground">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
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
              <div className="shrink-0 border-t border-border/80 bg-muted/35 px-5 py-3">{footer}</div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
