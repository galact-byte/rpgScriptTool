import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, AlertCircle, Info } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastItem = { id: number; message: string; type: "ok" | "err" | "info" };

type ToastCtx = {
  push: (message: string, type?: ToastItem["type"]) => void;
};

const Ctx = createContext<ToastCtx>({ push: () => {} });

export function ToastProvider({ children }: PropsWithChildren) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((message: string, type: ToastItem["type"] = "ok") => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setItems((prev) => prev.filter((x) => x.id !== id));
    }, 3200);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.id}
              data-notice={t.type}
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className={cn(
                "flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium backdrop-blur-md",
                t.type === "ok" && "border-success-border bg-success-bg/95 text-success-fg",
                t.type === "err" && "border-danger-border bg-danger-bg/95 text-danger-fg",
                t.type === "info" && "border-info-border bg-info-bg/95 text-info-fg"
              )}
              style={{ boxShadow: "var(--shadow-float)" }}
            >
              {t.type === "ok" && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
              {t.type === "err" && <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
              {t.type === "info" && <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
              <span className="min-w-0 flex-1 leading-snug">{t.message}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  return useContext(Ctx);
}
